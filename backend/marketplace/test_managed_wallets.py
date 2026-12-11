import json
import os
from unittest import skipUnless
from uuid import uuid4

from django.conf import settings
from django.test import Client, TestCase, override_settings
from web3 import HTTPProvider, Web3

from .models import Wallet
from .tests import API, DRAFT_DATA, PRICE, post
from .wallet_chain import FAUCET_WEI


@skipUnless(os.getenv("BLOCK_TRADE_RUN_CHAIN_TESTS") == "1", "Requer uma rede Hardhat local.")
@override_settings(DEBUG=True, BLOCK_TRADE_MANAGED_WALLETS=True, BLOCK_TRADE_CHAIN_ID=31337)
class ManagedWalletTests(TestCase):
    def test_accounts_fund_publish_buy_settle_and_withdraw(self):
        web3 = Web3(HTTPProvider(settings.BLOCK_TRADE_RPC_URL, request_kwargs={"timeout": 5}))
        self.assertEqual(web3.eth.chain_id, 31337)
        self.assertIn("hardhat", web3.client_version.lower())
        abi = json.loads(settings.BLOCK_TRADE_ABI_PATH.read_text(encoding="utf-8"))
        deployer = web3.eth.accounts[0]
        factory = web3.eth.contract(abi=abi["abi"], bytecode=abi["bytecode"])
        deployed = web3.eth.wait_for_transaction_receipt(factory.constructor(deployer).transact({"from": deployer}))
        self.assertEqual(deployed.status, 1)

        def create(name):
            client = Client()
            response = post(client, "/auth/register/", {
                "name": name, "email": f"{name.lower()}@example.invalid", "password": "Wallet-77-Local-E2E",
            })
            self.assertEqual(response.status_code, 201, response.content)
            account = response.json()["user"]
            self.assertTrue(account["managed_wallet"])
            address = account["wallet_address"]
            saved = Wallet.objects.get(address=address)
            self.assertNotIn("encrypted_key", account)
            self.assertIn("crypto", saved.encrypted_key)
            return client, address

        def act(client, kind, args=None, request_id=None, status=200):
            response = post(client, "/wallet/actions/", {
                "request_id": request_id or str(uuid4()), "kind": kind, "arguments": args or {},
            })
            self.assertEqual(response.status_code, status, response.content)
            return response.json()

        def wallet_activity(client):
            response = client.get(API + "/wallet/activity/")
            self.assertEqual(response.status_code, 200, response.content)
            return response.json()

        with self.settings(
            BLOCK_TRADE_CONTRACT_ADDRESS=deployed.contractAddress.lower(),
            BLOCK_TRADE_DEPLOY_BLOCK=deployed.blockNumber, BLOCK_TRADE_CONFIRMATIONS=0,
        ):
            seller, seller_address = create("Vendedor")
            buyer, buyer_address = create("Comprador")
            self.assertNotEqual(buyer_address, seller_address)
            for client in (seller, buyer):
                self.assertEqual(wallet_activity(client)["balance_wei"], "0")
            draft = post(seller, "/listings/", DRAFT_DATA).json()
            publish = {"draft_id": draft["id"]}
            act(seller, "publish", publish, status=409)

            funding_id = str(uuid4())
            funding = act(seller, "fund", request_id=funding_id)
            self.assertEqual(act(seller, "fund", request_id=funding_id), funding)
            self.assertEqual(wallet_activity(seller)["balance_wei"], str(FAUCET_WEI))
            act(buyer, "fund", request_id=funding_id, status=409)
            act(buyer, "fund")
            self.assertEqual(wallet_activity(buyer)["balance_wei"], str(FAUCET_WEI))

            act(seller, "publish", publish)
            catalog = buyer.get(API + "/listings/").json()["items"]
            self.assertEqual(catalog[0]["id"], draft["id"])
            listing_id = catalog[0]["listing_id"]
            bought = act(buyer, "buy", {"items": [{"listing_id": listing_id, "price_wei": PRICE}]})
            detail = f"{API}/listings/{draft['id']}/"
            self.assertEqual(buyer.get(detail).json()["status"], "reserved")
            self.assertEqual(buyer.get(API + "/listings/").json()["items"], [])
            order = buyer.get(API + "/orders/").json()["items"][0]
            self.assertEqual(order["status"], "custody")
            self.assertEqual(order["creation_tx"], bought["tx_hash"])
            self.assertEqual(wallet_activity(buyer)["custody_purchases_wei"], PRICE)
            self.assertEqual(wallet_activity(seller)["custody_sales_wei"], PRICE)
            summary = Client().get(API + "/chain/logs/").json()
            self.assertEqual(summary["escrowed_wei"], PRICE)
            deposit = next(event for event in summary["events"] if event["tx_hash"] == bought["tx_hash"])
            self.assertEqual(deposit["data"]["price"], PRICE)

            act(seller, "confirm", {"order_id": order["id"]}, status=409)
            act(buyer, "confirm", {"order_id": order["id"]})
            self.assertEqual(buyer.get(detail).json()["status"], "sold")
            self.assertEqual(wallet_activity(seller)["claimable_wei"], PRICE)
            withdrawal = act(seller, "withdraw")
            activity = wallet_activity(seller)
            self.assertEqual(activity["claimable_wei"], "0")
            self.assertEqual(activity["events"][0]["kind"], "Withdrawn")
            self.assertEqual(activity["events"][0]["tx_hash"], withdrawal["tx_hash"])
            self.assertEqual(activity["events"][0]["data"]["amount"], PRICE)
            summary = Client().get(API + "/chain/logs/").json()
            self.assertEqual(summary["escrowed_wei"], "0")
            self.assertEqual(summary["claimable_wei"], "0")
            self.assertEqual(sum(event["kind"] == "FaucetFunded" for event in summary["events"]), 2)
