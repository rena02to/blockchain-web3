from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q
from django.http import JsonResponse
from requests.exceptions import RequestException
from web3 import Web3
from web3.exceptions import Web3Exception

from .chain import ChainError, connect
from .http import ApiError, active_deployment, api, json_body, user_required, wallet_required
from .models import ChainEvent, ChainListing, ChainOrder, Wallet, WalletAction
from .wallet_chain import FAUCET_WEI, create_managed_wallet, execute_action, managed_wallets_enabled, refresh_index


def chain_snapshot():
    deployment = active_deployment()
    refresh_index()
    deployment.refresh_from_db()
    try:
        web3, contract = connect()
        height = deployment.indexed_block
        if height is None:
            raise ApiError(503, "Aguardando o primeiro bloco indexado do contrato.")
        return deployment, web3, contract, height
    except (ChainError, RequestException, Web3Exception) as exc:
        raise ApiError(503, "Não foi possível ler o contrato.") from exc


def event_entry(event):
    return {
        "kind": event.name, "tx_hash": event.tx_hash, "block_number": event.block_number,
        "log_index": event.log_index, "data": event.payload,
    }


def activity_entries(events, funding, web3, height):
    result = [event_entry(event) for event in events.order_by("-block_number", "-log_index")[:40]]
    hashes = {}
    for item in funding.filter(mined_block__lte=height).order_by("-mined_block")[:40]:
        if item.mined_block not in hashes:
            hashes[item.mined_block] = Web3.to_hex(web3.eth.get_block(item.mined_block)["hash"])
        if hashes[item.mined_block] == item.mined_hash:
            result.append({
                "kind": "FaucetFunded", "tx_hash": item.tx_hash, "block_number": item.mined_block, "log_index": -1,
                "data": {"sender": item.sender, "recipient": item.wallet.address, "amount": str(FAUCET_WEI)},
            })
    return sorted(result, key=lambda entry: (entry["block_number"], entry["log_index"]), reverse=True)[:40]


@api("GET")
def logs(request):
    deployment, web3, contract, height = chain_snapshot()
    try:
        return JsonResponse({
            "chain_id": deployment.chain_id, "contract_address": deployment.address, "block_number": height,
            "escrowed_wei": str(contract.functions.escrowed().call(block_identifier=height)),
            "claimable_wei": str(contract.functions.totalClaimable().call(block_identifier=height)),
            "balance_wei": str(web3.eth.get_balance(contract.address, block_identifier=height)),
            "events": activity_entries(
                ChainEvent.objects.filter(deployment=deployment, block_number__lte=height),
                WalletAction.objects.filter(deployment=deployment, kind="fund", succeeded=True).select_related("wallet"),
                web3, height,
            ),
        })
    except (RequestException, Web3Exception) as exc:
        raise ApiError(503, "Não foi possível consultar o bloco indexado.") from exc


@api("GET")
def wallet_activity(request):
    wallet = wallet_required(request)
    deployment, web3, contract, height = chain_snapshot()
    address = wallet.address
    checksum = Web3.to_checksum_address(address)
    all_orders = ChainOrder.objects.filter(deployment=deployment).filter(Q(buyer=address) | Q(seller=address))
    orders = list(all_orders.filter(status__in=[ChainOrder.Status.CUSTODY, ChainOrder.Status.DISPUTED]))
    ids = list(all_orders.values_list("onchain_id", flat=True))
    listing_ids = list(ChainListing.objects.filter(deployment=deployment, seller=address).values_list("onchain_id", flat=True))
    events = ChainEvent.objects.filter(deployment=deployment, block_number__lte=height).filter(
        Q(payload__orderId__in=ids) | Q(payload__listingId__in=listing_ids, name__startswith="Listing")
        | Q(payload__beneficiary=address) | Q(payload__recipient=address)
    )
    funding = WalletAction.objects.filter(deployment=deployment, wallet=wallet, kind="fund", succeeded=True)
    try:
        return JsonResponse({
            "address": address, "chain_id": deployment.chain_id, "block_number": height,
            "balance_wei": str(web3.eth.get_balance(checksum, block_identifier=height)),
            "claimable_wei": str(contract.functions.claimable(checksum).call(block_identifier=height)),
            "custody_purchases_wei": str(sum(int(order.price_wei) for order in orders if order.buyer == address)),
            "custody_sales_wei": str(sum(int(order.price_wei) for order in orders if order.seller == address)),
            "events": activity_entries(events, funding.select_related("wallet"), web3, height),
        })
    except (RequestException, Web3Exception) as exc:
        raise ApiError(503, "Não foi possível consultar o saldo no Hardhat.") from exc


@api("POST")
def wallet_create(request):
    user = user_required(request)
    if not managed_wallets_enabled():
        raise ApiError(503, "A criação de carteira está disponível no ambiente local.")
    with transaction.atomic():
        get_user_model().objects.select_for_update().get(pk=user.pk)
        wallet = Wallet.objects.filter(user=user).first() or create_managed_wallet(user)
    return JsonResponse({"wallet_address": wallet.address, "managed_wallet": bool(wallet.encrypted_key)})


@api("POST")
def wallet_action(request):
    return JsonResponse(execute_action(wallet_required(request), json_body(request)))
