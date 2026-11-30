import json
import os
from datetime import timedelta
from io import BytesIO
from tempfile import TemporaryDirectory
from unittest import skipUnless
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase, override_settings
from django.utils import timezone
from eth_account import Account
from eth_account.messages import encode_defunct
from PIL import Image
from requests.exceptions import ConnectionError
from web3 import HTTPProvider, Web3
from web3.eth import Eth

from .chain import sync_chain
from .models import ChainEvent, ChainOrder, Evidence, WalletChallenge

PRICE = "85000000000000000"
DRAFT_DATA = {
    "title": "Fone usado", "description": "Fone em bom estado", "category": "Eletrônicos",
    "condition": "Usado", "city": "Maceió", "price_wei": PRICE,
}
API = "/api/v1"
TEST_CONTRACT = "0x" + "a" * 40


def post(client, path, data):
    return client.post(API + path, data, content_type="application/json")


def connected_client(name, account=None):
    account = account or Account.create()
    client = Client()
    response = post(client, "/auth/register/", {
        "name": name, "email": f"{name.lower()}@example.com", "password": "Block-9vH2-V8q9-demo",
    })
    assert response.status_code == 201, response.content
    challenge = post(client, "/wallet/challenge/", {"address": account.address})
    assert challenge.status_code == 200, challenge.content
    signature = account.sign_message(encode_defunct(text=challenge.json()["message"])).signature
    verify = post(client, "/wallet/verify/", {"signature": Web3.to_hex(signature)})
    assert verify.status_code == 200, verify.content
    return client, account


@override_settings(
    BLOCK_TRADE_CONTRACT_ADDRESS=TEST_CONTRACT, BLOCK_TRADE_DEPLOY_BLOCK=0, BLOCK_TRADE_MANAGED_WALLETS=False,
)
class ApiTests(TestCase):
    def test_csrf_and_wallet_ownership(self):
        client = Client(enforce_csrf_checks=True)
        credentials = {"name": "Rafael", "email": "rafael@example.com", "password": "Block-Q6v-3Mj-test"}
        self.assertEqual(post(client, "/auth/register/", credentials).status_code, 403)
        response = client.get(API + "/auth/session/")
        self.assertEqual(response.json(), {"user": None})
        response = client.post(
            API + "/auth/register/", credentials, content_type="application/json",
            headers={"X-CSRFToken": client.cookies["csrftoken"].value},
        )
        self.assertEqual(response.status_code, 201, response.content)

        seller, wallet = connected_client("Marina")
        challenge = post(seller, "/wallet/challenge/", {"address": wallet.address}).json()["message"]
        wrong = Account.create().sign_message(encode_defunct(text=challenge))
        self.assertEqual(post(seller, "/wallet/verify/", {"signature": Web3.to_hex(wrong.signature)}).status_code, 400)
        valid = wallet.sign_message(encode_defunct(text=challenge))
        body = {"signature": Web3.to_hex(valid.signature)}
        self.assertEqual(post(seller, "/wallet/verify/", body).status_code, 200)
        self.assertEqual(post(seller, "/wallet/verify/", body).status_code, 400)

        second, _ = connected_client("Luiza")
        self.assertEqual(post(second, "/wallet/challenge/", {"address": wallet.address}).status_code, 409)
        unlinked = Client()
        self.assertEqual(post(unlinked, "/auth/register/", {
            "name": "Ana", "email": "ana@example.com", "password": "Block-Q6v-3Mj-test",
        }).status_code, 201)
        challenge = post(unlinked, "/wallet/challenge/", {"address": wallet.address}).json()["message"]
        claimed = wallet.sign_message(encode_defunct(text=challenge))
        self.assertEqual(post(unlinked, "/wallet/verify/", {
            "signature": Web3.to_hex(claimed.signature),
        }).status_code, 409)

    def test_wallet_challenge_only_accepts_its_session_before_expiry(self):
        original, wallet = connected_client("Rafael")
        user = get_user_model().objects.get(username="rafael@example.com")
        other_session = Client()
        other_session.force_login(user)

        challenge = post(original, "/wallet/challenge/", {"address": wallet.address}).json()
        signed = wallet.sign_message(encode_defunct(text=challenge["message"]))
        valid = {"signature": Web3.to_hex(signed.signature)}
        self.assertEqual(post(other_session, "/wallet/verify/", valid).status_code, 400)
        self.assertEqual(post(original, "/wallet/verify/", {"signature": "0x" + "00" * 65}).status_code, 400)
        WalletChallenge.objects.filter(user=user).update(expires_at=timezone.now() - timedelta(seconds=1))
        self.assertEqual(post(original, "/wallet/verify/", valid).status_code, 400)

    def test_draft_edit_and_photo_are_restricted_to_the_seller(self):
        seller, _ = connected_client("Rafael")
        buyer, _ = connected_client("Marina")
        self.assertEqual(post(seller, "/listings/", {**DRAFT_DATA, "price_wei": 85000}).status_code, 400)
        self.assertEqual(post(seller, "/listings/", {**DRAFT_DATA, "price_wei": str(2**256)}).status_code, 400)
        response = post(seller, "/listings/", DRAFT_DATA)
        self.assertEqual(response.status_code, 201, response.content)
        path = API + f"/listings/{response.json()['id']}/"
        self.assertEqual(response.json()["price_wei"], PRICE)
        self.assertEqual(Client().get(path).status_code, 404)
        self.assertEqual(buyer.patch(path, {"title": "Novo"}, content_type="application/json").status_code, 404)
        changed = seller.patch(path, {"title": "Novo"}, content_type="application/json")
        self.assertEqual(changed.json()["title"], "Novo")

        with TemporaryDirectory() as media_root, self.settings(MEDIA_ROOT=media_root):
            with BytesIO() as buffer:
                Image.new("RGB", (16, 16)).save(buffer, format="PNG")
                photo = SimpleUploadedFile("sample.png", buffer.getvalue(), content_type="image/png")
            response = seller.post(path + "photo/", {"photo": photo})
            self.assertEqual(response.status_code, 200, response.content)
            self.assertTrue(response.json()["photo_url"].endswith(".jpg"))
        catalog = Client().get(API + "/listings/")
        self.assertEqual(catalog.json()["items"], [])


@skipUnless(os.getenv("BLOCK_TRADE_RUN_CHAIN_TESTS") == "1", "Requer um nó Hardhat local dedicado.")
@override_settings(BLOCK_TRADE_MANAGED_WALLETS=False)
class HardhatIntegrationTests(TestCase):
    def test_arbitration_sync_and_reorg(self):
        web3 = Web3(HTTPProvider(settings.BLOCK_TRADE_RPC_URL, request_kwargs={"timeout": 5}))
        self.assertEqual(web3.eth.chain_id, 31337, "Use uma rede Hardhat local de testes.")
        self.assertIn("hardhat", web3.client_version.lower())
        artifact = json.loads(settings.BLOCK_TRADE_ABI_PATH.read_text(encoding="utf-8"))
        admin_client, admin = connected_client("Arbitro")
        seller_client, seller = connected_client("Vendedor")
        buyer_client, buyer = connected_client("Comprador")
        outsider_client, _ = connected_client("Visitante")
        funder = web3.eth.accounts[0]
        for account in (admin, seller, buyer):
            receipt = web3.eth.wait_for_transaction_receipt(web3.eth.send_transaction({
                "from": funder, "to": account.address, "value": Web3.to_wei(2, "ether"),
            }))
            self.assertEqual(receipt.status, 1)

        def send(signer, action, value=0):
            transaction = action.build_transaction({
                "from": signer.address, "nonce": web3.eth.get_transaction_count(signer.address),
                "value": value, "gas": 3_000_000, "chainId": 31337,
            })
            signed = signer.sign_transaction(transaction)
            receipt = web3.eth.wait_for_transaction_receipt(web3.eth.send_raw_transaction(signed.raw_transaction))
            self.assertEqual(receipt.status, 1)
            return receipt

        factory = web3.eth.contract(abi=artifact["abi"], bytecode=artifact["bytecode"])
        deploy = send(admin, factory.constructor(admin.address))
        market = web3.eth.contract(address=deploy.contractAddress, abi=artifact["abi"])
        with self.settings(
            BLOCK_TRADE_CHAIN_ID=31337, BLOCK_TRADE_CONTRACT_ADDRESS=deploy.contractAddress.lower(),
            BLOCK_TRADE_DEPLOY_BLOCK=deploy.blockNumber, BLOCK_TRADE_CONFIRMATIONS=0,
        ):
            self.assertEqual(Client().get(API + "/health/").json()["status"], "ok")
            self.assertEqual(sync_chain()[0], 1)
            first_publication_tx = None
            for title in ("Fone", "Câmera"):
                draft = post(seller_client, "/listings/", {**DRAFT_DATA, "title": title}).json()
                receipt = send(seller, market.functions.createListing(int(PRICE)))
                response = post(seller_client, f"/listings/{draft['id']}/publication/", {
                    "tx_hash": Web3.to_hex(receipt.transactionHash),
                })
                self.assertEqual(response.json()["status"], "pending")
                if first_publication_tx is None:
                    first_publication_tx = Web3.to_hex(receipt.transactionHash)
            self.assertEqual(sync_chain(batch_size=1)[0], 2)
            unrelated_draft = post(outsider_client, "/listings/", DRAFT_DATA).json()
            unrelated = post(outsider_client, f"/listings/{unrelated_draft['id']}/publication/", {
                "tx_hash": first_publication_tx,
            })
            self.assertEqual(unrelated.status_code, 200)
            self.assertEqual(unrelated.json()["status"], "pending")
            self.assertIsNone(unrelated.json()["listing_id"])
            catalog = Client().get(API + "/listings/").json()["items"]
            self.assertEqual({row["listing_id"] for row in catalog}, {"1", "2"})

            updated_price = int(PRICE) * 2
            send(seller, market.functions.updateListing(2, updated_price))
            self.assertEqual(sync_chain()[0], 1)
            catalog = Client().get(API + "/listings/").json()["items"]
            self.assertEqual({row["listing_id"]: row["price_wei"] for row in catalog}, {
                "1": PRICE, "2": str(updated_price),
            })
            send(buyer, market.functions.buyBatch([1, 2], [int(PRICE), updated_price]), int(PRICE) + updated_price)
            with patch.object(Eth, "get_transaction_receipt", side_effect=ConnectionError("RPC indisponível")):
                with self.assertRaises(ConnectionError):
                    sync_chain()
            self.assertEqual(ChainOrder.objects.count(), 0)
            self.assertEqual(sync_chain()[0], 2)
            self.assertEqual(Client().get(API + "/listings/").json()["items"], [])
            self.assertEqual(buyer_client.get(API + "/orders/1/").json()["status"], "custody")
            self.assertEqual(outsider_client.get(API + "/orders/1/").status_code, 404)
            self.assertEqual(outsider_client.get(API + "/arbitration/disputes/").status_code, 403)

            for index, client, signer in ((1, buyer_client, buyer), (2, seller_client, seller)):
                response = post(client, f"/orders/{index}/evidence/", {"content": f"Prova privada {index}"})
                self.assertEqual(response.status_code, 201, response.content)
                digest = response.json()["evidence_hash"]
                self.assertEqual(client.get(API + f"/orders/{index}/evidence/").json()["record"], None)
                send(signer, market.functions.openDispute(index, Web3.to_bytes(hexstr=digest)))
            self.assertEqual(sync_chain()[0], 2)
            self.assertEqual(sync_chain()[0], 0)
            disputes = admin_client.get(API + "/arbitration/disputes/").json()["items"]
            self.assertEqual([item["id"] for item in disputes], ["1", "2"])
            private = API + "/orders/1/evidence/"
            self.assertEqual(admin_client.get(private).json()["record"]["content"], "Prova privada 1")
            self.assertEqual(outsider_client.get(private).status_code, 404)

            snapshot = web3.provider.make_request("evm_snapshot", [])["result"]
            send(admin, market.functions.resolveDispute(1, True))
            send(admin, market.functions.resolveDispute(2, False))
            self.assertEqual(sync_chain()[0], 4)
            self.assertEqual(buyer_client.get(API + "/orders/1/").json()["status"], "refunded")
            self.assertEqual(seller_client.get(API + "/orders/2/").json()["status"], "released")
            self.assertEqual(post(buyer_client, "/orders/1/evidence/", {"content": "Nova prova"}).status_code, 409)
            self.assertEqual(Client().get(API + "/listings/").json()["items"][0]["listing_id"], "1")
            for client, account, amount in ((buyer_client, buyer, PRICE), (seller_client, seller, str(updated_price))):
                path = API + "/wallet/balance/"
                self.assertEqual(client.get(path).json()["claimable_wei"], amount)
                send(account, market.functions.withdraw(account.address))
                self.assertEqual(sync_chain()[0], 1)
                self.assertEqual(client.get(path).json()["claimable_wei"], "0")
                self.assertEqual(client.get(path).json()["last_withdrawal"]["amount_wei"], amount)

            self.assertEqual(sync_chain()[0], 0)
            self.assertEqual(ChainOrder.objects.count(), 2)
            self.assertTrue(web3.provider.make_request("evm_revert", [snapshot])["result"])
            for _ in range(4):
                web3.provider.make_request("evm_mine", [])
            sync_chain()
            self.assertEqual(ChainEvent.objects.filter(name="Withdrawn").count(), 0)
            self.assertEqual(ChainOrder.objects.filter(status=ChainOrder.Status.DISPUTED).count(), 2)
            self.assertEqual(Evidence.objects.count(), 2)
            self.assertEqual(admin_client.get(private).json()["record"]["content"], "Prova privada 1")

            send(admin, market.functions.transferOwnership(buyer.address))
            send(buyer, market.functions.acceptOwnership())
            # Authorization reads the current contract owner, even before the new block is indexed.
            self.assertEqual(admin_client.get(private).status_code, 404)
            self.assertEqual(buyer_client.get(API + "/arbitration/disputes/").status_code, 200)
