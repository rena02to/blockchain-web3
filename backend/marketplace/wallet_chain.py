from uuid import UUID

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from eth_account import Account
from requests.exceptions import RequestException
from web3 import Web3
from web3.exceptions import TransactionNotFound, Web3Exception

from .chain import ChainError, connect, sync_chain
from .http import ApiError, active_deployment, uint256
from .listings import projected_drafts
from .models import ChainOrder, Deployment, Evidence, ListingDraft, Wallet, WalletAction

FAUCET_WEI = 5 * 10**17
KINDS = {"fund", "publish", "update", "cancel", "buy", "confirm", "refund", "withdraw", "dispute", "resolve"}


def managed_wallets_enabled():
    return settings.DEBUG and settings.BLOCK_TRADE_CHAIN_ID == 31337 and settings.BLOCK_TRADE_MANAGED_WALLETS


def create_managed_wallet(user):
    account = Account.create()
    encrypted = Account.encrypt(
        account.key, settings.BLOCK_TRADE_WALLET_SECRET, kdf="pbkdf2", iterations=150_000,
    )
    return Wallet.objects.create(user=user, address=account.address.lower(), encrypted_key=encrypted)


def local_contract():
    if not managed_wallets_enabled():
        raise ApiError(503, "Ative as carteiras de teste na rede Hardhat local.")
    active_deployment()
    try:
        web3, contract = connect()
        if "hardhat" not in web3.client_version.lower() or not web3.eth.get_code(contract.address):
            raise ApiError(503, "O contrato não está disponível no nó Hardhat local.")
        return web3, contract
    except (ChainError, RequestException, Web3Exception) as exc:
        raise ApiError(503, "Não foi possível acessar o contrato no Hardhat local.") from exc


def refresh_index():
    try:
        sync_chain()
    except ChainError as exc:
        raise ApiError(503, str(exc)) from exc
    except (RequestException, Web3Exception) as exc:
        raise ApiError(503, "O histórico está aguardando sincronização. Confira a conexão com o RPC.") from exc


def request_uuid(value):
    try:
        return UUID(value)
    except (ValueError, AttributeError, TypeError) as exc:
        raise ApiError(400, "Identificador da operação inválido.") from exc


def form_action(deployment, wallet, contract, kind, args):
    functions = contract.functions
    if kind in {"publish", "update", "cancel"}:
        draft = projected_drafts(deployment).filter(pk=request_uuid(args.get("draft_id")), seller=wallet).first()
        if draft is None:
            raise ApiError(404, "Anúncio não encontrado.")
        if kind == "publish":
            if draft.chain_listing_id:
                raise ApiError(409, "Este anúncio já foi publicado.")
            return functions.createListing(int(draft.expected_price_wei)), 0, draft
        if draft.chain_status != "available":
            raise ApiError(409, "A operação exige um anúncio disponível.")
        listing_id = int(draft.chain_listing_id)
        if kind == "cancel":
            return functions.cancelListing(listing_id), 0, None
        return functions.updateListing(listing_id, int(uint256(args.get("price_wei"), positive=True))), 0, None
    if kind == "buy":
        items = args.get("items")
        if not isinstance(items, list) or not 1 <= len(items) <= 20 or not all(isinstance(item, dict) for item in items):
            raise ApiError(400, "Selecione de 1 a 20 anúncios.")
        ids = [int(uint256(item.get("listing_id"), positive=True)) for item in items]
        prices = [int(uint256(item.get("price_wei"), positive=True)) for item in items]
        if len(set(ids)) != len(ids) or sum(prices) >= 2**256:
            raise ApiError(400, "O carrinho contém itens repetidos ou um total inválido.")
        call = functions.buy(ids[0], prices[0]) if len(ids) == 1 else functions.buyBatch(ids, prices)
        return call, sum(prices), None
    if kind == "withdraw":
        return functions.withdraw(Web3.to_checksum_address(wallet.address)), 0, None
    if kind == "accept_owner":
        return functions.acceptOwnership(), 0, None
    order_id = uint256(args.get("order_id"), positive=True)
    if kind == "dispute":
        record = Evidence.objects.filter(
            pk=request_uuid(args.get("evidence_id")), deployment=deployment, author=wallet, order_id=order_id,
        ).first()
        if record is None or not ChainOrder.objects.filter(
            deployment=deployment, onchain_id=order_id, creation_tx=record.order_creation_tx,
            creation_log_index=record.order_creation_log_index,
        ).exists():
            raise ApiError(404, "Evidência não encontrada para este pedido.")
        return functions.openDispute(int(order_id), Web3.to_bytes(hexstr=record.digest)), 0, None
    if kind == "resolve":
        refund = args.get("refund")
        if type(refund) is not bool:
            raise ApiError(400, "Informe o resultado da arbitragem.")
        return functions.resolveDispute(int(order_id), refund), 0, None
    call = functions.confirmReceipt if kind == "confirm" else functions.refund
    return call(int(order_id)), 0, None


def prepare_action(wallet, action_id, kind, args, web3, contract):
    deployment = active_deployment()
    with transaction.atomic():
        deployment = Deployment.objects.select_for_update().get(pk=deployment.pk)
        previous = WalletAction.objects.filter(pk=action_id).first()
        if previous:
            if (previous.deployment_id, previous.wallet_id, previous.kind, previous.arguments) != (
                deployment.id, wallet.id, kind, args,
            ):
                raise ApiError(409, "Este identificador já está associado a outra operação.")
            return previous
        sender = web3.eth.accounts[0] if kind == "fund" else Web3.to_checksum_address(wallet.address)
        if WalletAction.objects.filter(deployment=deployment, sender__iexact=sender, succeeded__isnull=True).exists():
            raise ApiError(409, "Há uma operação pendente para este remetente. Aguarde ou tente a operação anterior.")
        if kind == "fund":
            if web3.eth.get_balance(Web3.to_checksum_address(wallet.address)) >= 2 * FAUCET_WEI:
                raise ApiError(409, "O saldo deve estar abaixo de 1 ETH para receber mais fundos.")
            last = WalletAction.objects.filter(
                deployment=deployment, wallet=wallet, kind="fund", succeeded=True,
            ).order_by("-created_at").first()
            if last and (timezone.now() - last.created_at).total_seconds() < 15:
                raise ApiError(429, "Aguarde 15 segundos antes de adicionar mais fundos.")
        nonce = web3.eth.get_transaction_count(sender, "pending")
        action = WalletAction(
            id=action_id, deployment=deployment, wallet=wallet, kind=kind, arguments=args,
            sender=sender.lower(), nonce=nonce, start_block=web3.eth.block_number,
        )
        draft = None
        if kind != "fund":
            call, amount, draft = form_action(deployment, wallet, contract, kind, args)
            balance = web3.eth.get_balance(sender)
            if balance <= amount:
                raise ApiError(409, "Saldo insuficiente para o valor e a taxa da transação.")
            params = {"from": sender, "value": amount, "nonce": nonce, "chainId": 31337, "gasPrice": web3.eth.gas_price}
            try:
                gas = call.estimate_gas({"from": sender, "value": amount})
            except Web3Exception as exc:
                raise ApiError(409, "O contrato recusou a operação. Confira o preço, o estado do pedido e a carteira.") from exc
            if balance < amount + gas * params["gasPrice"]:
                raise ApiError(409, "Saldo insuficiente para pagar a taxa da transação.")
            params["gas"] = gas
            try:
                key = Account.decrypt(wallet.encrypted_key, settings.BLOCK_TRADE_WALLET_SECRET)
            except ValueError as exc:
                raise ApiError(503, "A chave de configuração da carteira mudou.") from exc
            signer = Account.from_key(key)
            if signer.address.lower() != wallet.address:
                raise ApiError(503, "A carteira salva não corresponde à conta.")
            signed = signer.sign_transaction(call.build_transaction(params))
            action.tx_hash = Web3.to_hex(signed.hash)
            action.raw_transaction = Web3.to_hex(signed.raw_transaction)
        action.save()
        if draft:
            ListingDraft.objects.filter(pk=draft.pk).update(publication_tx=action.tx_hash)
    return action


def funding_hash(action, web3):
    sender = Web3.to_checksum_address(action.sender)
    recipient = Web3.to_checksum_address(action.wallet.address)
    if web3.eth.get_transaction_count(sender, "pending") <= action.nonce:
        return Web3.to_hex(web3.eth.send_transaction({
            "from": sender, "to": recipient, "value": FAUCET_WEI, "nonce": action.nonce, "gas": 21_000,
        }))
    # Recover the hash after a transport failure without allocating another nonce.
    for height in [*range(action.start_block, web3.eth.block_number + 1), "pending"]:
        for tx in web3.eth.get_block(height, full_transactions=True)["transactions"]:
            if tx["from"].lower() == action.sender and tx["nonce"] == action.nonce:
                if (tx["to"], tx["value"]) == (recipient, FAUCET_WEI):
                    return Web3.to_hex(tx["hash"])
                raise ApiError(409, "O nonce do faucet foi usado por outra transação.")
    raise ApiError(503, "O envio de fundos ainda está pendente. Tente a mesma operação.")


def submit_action(action, web3):
    if action.succeeded is not None:
        return action
    if action.kind == "fund":
        with transaction.atomic():
            action = WalletAction.objects.select_for_update().get(pk=action.pk)
            if not action.tx_hash:
                action.tx_hash = funding_hash(action, web3)
                action.save(update_fields=["tx_hash"])
    else:
        try:
            web3.eth.get_transaction(action.tx_hash)
        except TransactionNotFound:
            try:
                web3.eth.send_raw_transaction(action.raw_transaction)
            except Web3Exception:
                web3.eth.get_transaction(action.tx_hash)
    receipt = web3.eth.wait_for_transaction_receipt(action.tx_hash, timeout=12)
    action.mined_block = receipt["blockNumber"]
    action.mined_hash = Web3.to_hex(receipt["blockHash"])
    action.succeeded = receipt["status"] == 1
    action.save(update_fields=["mined_block", "mined_hash", "succeeded"])
    return action


def execute_action(wallet, data):
    if not wallet.encrypted_key:
        raise ApiError(409, "Use uma carteira de teste gerada pela sua conta.")
    kind, args = data.get("kind"), data.get("arguments", {})
    if not isinstance(kind, str) or kind not in KINDS or not isinstance(args, dict):
        raise ApiError(400, "Operação inválida.")
    action_id = request_uuid(data.get("request_id"))
    web3, contract = local_contract()
    try:
        action = prepare_action(wallet, action_id, kind, args, web3, contract)
        action = submit_action(action, web3)
        if not action.succeeded:
            raise ApiError(409, "A transação foi revertida pelo contrato.")
        if Web3.to_hex(web3.eth.get_block(action.mined_block)["hash"]) != action.mined_hash:
            raise ApiError(409, "A transação saiu da cadeia após uma reorganização.")
    except (RequestException, Web3Exception) as exc:
        raise ApiError(503, "Operação aguardando a rede. Tente novamente para consultar o mesmo envio.") from exc
    refresh_index()
    return {"tx_hash": action.tx_hash, "block_number": action.mined_block}
