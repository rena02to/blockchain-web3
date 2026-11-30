import json

from django.conf import settings
from django.db import transaction
from eth_utils import event_abi_to_log_topic
from web3 import HTTPProvider, Web3

from .models import ChainEvent, ChainListing, ChainOrder, ClaimBalance, Deployment

EVENTS = {
    "OwnershipTransferred", "ListingCreated", "ListingUpdated", "ListingCancelled",
    "OrderCreated", "DisputeOpened", "OrderSettled", "DisputeResolved", "Withdrawn",
}


class ChainError(Exception):
    pass


def configured_deployment(create=False):
    address = settings.BLOCK_TRADE_CONTRACT_ADDRESS
    if not Web3.is_address(address) or int(address, 16) == 0:
        raise ChainError("Configure BLOCK_TRADE_CONTRACT_ADDRESS com o endereço do contrato.")
    identity = {"chain_id": settings.BLOCK_TRADE_CHAIN_ID, "address": address.lower()}
    if create:
        deployment, _ = Deployment.objects.get_or_create(
            **identity, defaults={"deploy_block": settings.BLOCK_TRADE_DEPLOY_BLOCK},
        )
    else:
        deployment = Deployment.objects.filter(**identity).first()
    if deployment and deployment.deploy_block != settings.BLOCK_TRADE_DEPLOY_BLOCK:
        raise ChainError("O bloco de deploy não coincide com o bloco cadastrado para este contrato.")
    return deployment


def connect():
    try:
        abi = json.loads(settings.BLOCK_TRADE_ABI_PATH.read_text(encoding="utf-8"))["abi"]
    except (OSError, KeyError, ValueError, TypeError) as exc:
        raise ChainError("ABI ausente ou inválida. Compile o contrato com npm run build.") from exc
    web3 = Web3(HTTPProvider(settings.BLOCK_TRADE_RPC_URL, request_kwargs={"timeout": 5}))
    if web3.eth.chain_id != settings.BLOCK_TRADE_CHAIN_ID:
        raise ChainError("A rede do RPC é diferente de BLOCK_TRADE_CHAIN_ID.")
    contract = web3.eth.contract(
        address=Web3.to_checksum_address(settings.BLOCK_TRADE_CONTRACT_ADDRESS), abi=abi,
    )
    return web3, contract


def current_owner():
    _, contract = connect()
    return contract.functions.owner().call().lower()


def event_value(value):
    if isinstance(value, bool):
        return value
    if isinstance(value, int):
        return str(value)
    if isinstance(value, bytes):
        return Web3.to_hex(value)
    return value.lower()


def apply_event(event):
    data = event.payload
    deployment = event.deployment
    name = event.name
    listings = ChainListing.objects.filter(deployment=deployment)
    orders = ChainOrder.objects.filter(deployment=deployment)
    if name == "OwnershipTransferred":
        deployment.owner = data["newOwner"]
    elif name == "ListingCreated":
        listings.create(
            deployment=deployment, onchain_id=data["listingId"], seller=data["seller"],
            initial_price_wei=data["price"], price_wei=data["price"], creation_tx=event.tx_hash,
            status=ChainListing.Status.AVAILABLE,
        )
    elif name == "ListingUpdated":
        listing = listings.get(onchain_id=data["listingId"])
        listing.price_wei = data["price"]
        listing.save(update_fields=["price_wei"])
    elif name == "ListingCancelled":
        listing = listings.get(onchain_id=data["listingId"])
        listing.status = ChainListing.Status.CANCELLED
        listing.save(update_fields=["status"])
    elif name == "OrderCreated":
        listing = listings.get(onchain_id=data["listingId"])
        if (
            listing.status != ChainListing.Status.AVAILABLE or data["buyer"] == listing.seller
            or (data["seller"], data["price"]) != (listing.seller, listing.price_wei)
        ):
            raise ChainError("OrderCreated diverge do anúncio indexado.")
        listing.status = ChainListing.Status.RESERVED
        listing.save(update_fields=["status"])
        orders.create(
            deployment=deployment, onchain_id=data["orderId"], listing=listing, buyer=data["buyer"],
            seller=data["seller"], price_wei=data["price"], status=ChainOrder.Status.CUSTODY,
            creation_tx=event.tx_hash, creation_log_index=event.log_index, created_block=event.block_number,
        )
    elif name == "DisputeOpened":
        order = orders.get(onchain_id=data["orderId"])
        if order.status != ChainOrder.Status.CUSTODY or data["participant"] not in (order.buyer, order.seller):
            raise ChainError("DisputeOpened diverge do pedido indexado.")
        order.status = ChainOrder.Status.DISPUTED
        order.evidence_hash = data["evidenceHash"]
        order.dispute_opener = data["participant"]
        order.save(update_fields=["status", "evidence_hash", "dispute_opener"])
    elif name == "OrderSettled":
        order = orders.select_related("listing").get(onchain_id=data["orderId"])
        beneficiary = order.buyer if data["status"] == "4" else order.seller
        if (
            order.status not in (ChainOrder.Status.CUSTODY, ChainOrder.Status.DISPUTED)
            or data["status"] not in ("3", "4") or beneficiary != data["beneficiary"]
            or order.price_wei != data["amount"]
        ):
            raise ChainError("OrderSettled diverge do pedido indexado.")
        order.status, order.listing.status = {
            "3": (ChainOrder.Status.RELEASED, ChainListing.Status.SOLD),
            "4": (ChainOrder.Status.REFUNDED, ChainListing.Status.AVAILABLE),
        }[data["status"]]
        order.settlement_tx = event.tx_hash
        order.save(update_fields=["status", "settlement_tx"])
        order.listing.save(update_fields=["status"])
        change_balance(deployment, data["beneficiary"], int(data["amount"]))
    elif name == "DisputeResolved":
        order = orders.get(onchain_id=data["orderId"])
        status = ChainOrder.Status.REFUNDED if data["refundBuyer"] else ChainOrder.Status.RELEASED
        if (order.status != status or not order.evidence_hash or order.settlement_tx != event.tx_hash
            or deployment.owner != data["administrator"]):
            raise ChainError("DisputeResolved diverge da liquidação ou do árbitro indexado.")
        order.resolution_admin = data["administrator"]
        order.save(update_fields=["resolution_admin"])
    elif name == "Withdrawn":
        change_balance(deployment, data["beneficiary"], -int(data["amount"]))


def change_balance(deployment, address, delta):
    balance, _ = ClaimBalance.objects.get_or_create(
        deployment=deployment, address=address, defaults={"amount_wei": "0"},
    )
    amount = int(balance.amount_wei) + delta
    if amount < 0:
        raise ChainError("Histórico de saques incompleto. Confira o bloco cadastrado para o deploy.")
    balance.amount_wei = str(amount)
    balance.save(update_fields=["amount_wei"])


def reset_projection(deployment):
    ChainEvent.objects.filter(deployment=deployment).delete()
    ChainListing.objects.filter(deployment=deployment).delete()
    ClaimBalance.objects.filter(deployment=deployment).delete()
    deployment.indexed_block = None
    deployment.indexed_hash = ""
    deployment.owner = ""
    deployment.save(update_fields=["indexed_block", "indexed_hash", "owner"])


def block_hash(web3, height):
    return Web3.to_hex(web3.eth.get_block(height)["hash"])


def sync_chain(batch_size=500):
    deployment_id = configured_deployment(create=True).pk
    if settings.BLOCK_TRADE_CONFIRMATIONS < 0 or batch_size < 1:
        raise ChainError("Use confirmações não negativas e um lote positivo.")
    web3, contract = connect()
    decoders = {
        Web3.to_hex(event_abi_to_log_topic(item)): contract.events[item["name"]]()
        for item in contract.abi if item["type"] == "event" and item["name"] in EVENTS
    }
    if {decoder.event_name for decoder in decoders.values()} != EVENTS:
        raise ChainError("A ABI não contém todos os eventos esperados do marketplace.")

    head = web3.eth.block_number
    target = head - settings.BLOCK_TRADE_CONFIRMATIONS
    # In a reset or reorg, rebuild only the indexed tables. Drafts and evidence keep their identities.
    with transaction.atomic():
        deployment = Deployment.objects.select_for_update().get(pk=deployment_id)
        if deployment.indexed_block is not None and (
            deployment.indexed_block > head
            or block_hash(web3, deployment.indexed_block) != deployment.indexed_hash
        ):
            reset_projection(deployment)
    if target < deployment.deploy_block:
        return 0, deployment.indexed_block
    if not web3.eth.get_code(contract.address, block_identifier=target):
        raise ChainError("O contrato não está no bloco de destino. Confira o endereço e o bloco do deploy.")

    processed = 0
    while True:
        with transaction.atomic():
            deployment = Deployment.objects.select_for_update().get(pk=deployment_id)
            if deployment.indexed_block is None:
                start = deployment.deploy_block
            else:
                if deployment.indexed_block >= target:
                    return processed, deployment.indexed_block
                if block_hash(web3, deployment.indexed_block) != deployment.indexed_hash:
                    raise ChainError("A rede mudou durante a sincronização. Execute o comando novamente.")
                start = deployment.indexed_block + 1
            end = min(start + batch_size - 1, target)
            anchor = block_hash(web3, end)
            logs = web3.eth.get_logs({
                "address": contract.address, "fromBlock": start, "toBlock": end,
                "topics": [list(decoders)],
            })
            receipts = {}
            for raw in sorted(logs, key=lambda item: (item["blockNumber"], item["logIndex"])):
                topic = Web3.to_hex(raw["topics"][0])
                if (
                    raw.get("removed") or topic not in decoders
                    or raw["address"].lower() != deployment.address
                    or not start <= raw["blockNumber"] <= end
                ):
                    raise ChainError("O RPC retornou um log inesperado.")
                tx_hash = Web3.to_hex(raw["transactionHash"])
                if tx_hash not in receipts:
                    receipts[tx_hash] = web3.eth.get_transaction_receipt(tx_hash)
                receipt = receipts[tx_hash]
                if receipt["status"] != 1 or receipt["blockHash"] != raw["blockHash"]:
                    raise ChainError("O log não corresponde a uma transação confirmada neste bloco.")
                decoded = decoders[topic].process_log(raw)
                event = ChainEvent.objects.create(
                    deployment=deployment, name=decoded["event"], block_number=raw["blockNumber"],
                    block_hash=Web3.to_hex(raw["blockHash"]), tx_hash=tx_hash,
                    log_index=raw["logIndex"],
                    payload={name: event_value(value) for name, value in decoded["args"].items()},
                )
                apply_event(event)
            if block_hash(web3, end) != anchor:
                raise ChainError("A rede mudou durante a sincronização. Execute o comando novamente.")
            deployment.indexed_block = end
            deployment.indexed_hash = anchor
            deployment.save(update_fields=["indexed_block", "indexed_hash", "owner"])
            processed += len(logs)
