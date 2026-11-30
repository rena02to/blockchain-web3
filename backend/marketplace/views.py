import json
from uuid import uuid4

from django.conf import settings
from django.db import DatabaseError, connection
from django.db.models import Q
from django.http import JsonResponse
from requests.exceptions import RequestException
from web3 import Web3
from web3.exceptions import Web3Exception

from .chain import ChainError, configured_deployment, current_owner
from .http import ApiError, active_deployment, api, json_body, page, text_field, uint256, wallet_required
from .models import ChainEvent, ChainOrder, ClaimBalance, Evidence


def csrf_failure(request, reason=""):
    if request.path.startswith("/api/v1/"):
        return JsonResponse({"error": "Token CSRF inválido ou ausente."}, status=403)
    from django.views.csrf import csrf_failure as default_failure
    return default_failure(request, reason=reason)


@api("GET")
def health(request):
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
    except DatabaseError:
        return JsonResponse({"status": "unavailable", "database": "unavailable"}, status=503)
    return JsonResponse({"status": "ok", "database": "ok"})


@api("GET")
def chain_status(request):
    from .wallet_chain import managed_wallets_enabled

    deployment = None
    if settings.BLOCK_TRADE_CONTRACT_ADDRESS:
        try:
            deployment = configured_deployment()
        except ChainError as exc:
            raise ApiError(503, str(exc)) from exc
    return JsonResponse({
        "chain_id": settings.BLOCK_TRADE_CHAIN_ID,
        "contract_address": settings.BLOCK_TRADE_CONTRACT_ADDRESS or None,
        "deploy_block": settings.BLOCK_TRADE_DEPLOY_BLOCK,
        "indexed_block": deployment.indexed_block if deployment else None,
        "indexed_arbiter": (deployment.owner or None) if deployment else None,
        "confirmations": settings.BLOCK_TRADE_CONFIRMATIONS,
        "managed_wallets": managed_wallets_enabled(),
    })


@api("GET")
def balance(request):
    wallet = wallet_required(request)
    deployment = active_deployment()
    amount = ClaimBalance.objects.filter(
        deployment=deployment, address=wallet.address,
    ).values_list("amount_wei", flat=True).first()
    latest = ChainEvent.objects.filter(
        deployment=deployment, name="Withdrawn", payload__beneficiary=wallet.address,
    ).order_by("-block_number", "-log_index").first()
    return JsonResponse({
        "address": wallet.address,
        "claimable_wei": (amount or "0") if deployment.indexed_block is not None else None,
        "last_withdrawal": {
            "tx_hash": latest.tx_hash, "recipient": latest.payload["recipient"], "amount_wei": latest.payload["amount"],
        } if latest else None,
    })


def chain_orders(deployment):
    return ChainOrder.objects.filter(deployment=deployment).select_related("listing")


def serialized_order(order):
    return {
        "id": order.onchain_id,
        "listing_id": order.listing.onchain_id,
        "buyer": order.buyer,
        "seller": order.seller,
        "price_wei": order.price_wei,
        "status": order.status,
        "creation_tx": order.creation_tx,
        "created_block": order.created_block,
        "evidence_hash": order.evidence_hash or None,
        "dispute_opener": order.dispute_opener or None,
        "resolution_admin": order.resolution_admin or None,
        "settlement_tx": order.settlement_tx or None,
    }


def is_arbiter(wallet):
    try:
        return wallet.address == current_owner()
    except (ChainError, RequestException, Web3Exception):
        raise ApiError(503, "Não foi possível consultar a carteira administradora no contrato.") from None


def read_order(request, order_id, *, participant_only=False):
    wallet = wallet_required(request)
    order = chain_orders(active_deployment()).filter(onchain_id=uint256(order_id, positive=True)).first()
    if order is None:
        raise ApiError(404, "Pedido não encontrado.")
    participant = wallet.address in (order.buyer, order.seller)
    if not participant and (participant_only or not order.evidence_hash or not is_arbiter(wallet)):
        raise ApiError(404, "Pedido não encontrado.")
    return wallet, order


@api("GET")
def orders(request):
    wallet = wallet_required(request)
    rows = chain_orders(active_deployment()).filter(Q(buyer=wallet.address) | Q(seller=wallet.address))
    return page(request, rows.order_by("-created_block", "-creation_log_index"), serialized_order)


@api("GET")
def order_detail(request, order_id):
    _, order = read_order(request, order_id)
    return JsonResponse(serialized_order(order))


@api("GET")
def arbitration(request):
    wallet = wallet_required(request)
    deployment = active_deployment()
    if not is_arbiter(wallet):
        raise ApiError(403, "Esta carteira não é a administradora do contrato.")
    rows = chain_orders(deployment).filter(status=ChainOrder.Status.DISPUTED)
    return page(request, rows.order_by("created_block", "creation_log_index"), serialized_order)


@api("GET", "POST")
def evidence(request, order_id):
    wallet, order = read_order(request, order_id, participant_only=request.method == "POST")
    identity = {
        "deployment_id": order.deployment_id, "order_id": order.onchain_id,
        "order_creation_tx": order.creation_tx, "order_creation_log_index": order.creation_log_index,
    }
    if request.method == "POST":
        if order.status != ChainOrder.Status.CUSTODY:
            raise ApiError(409, "O pedido precisa estar em custódia para preparar a evidência.")
        content = text_field(json_body(request), "content", 8000)
        record_id = uuid4()
        record = {
            "version": 1, "id": str(record_id), "chain_id": order.deployment.chain_id,
            "contract": order.deployment.address, "order_id": order.onchain_id, "creation_tx": order.creation_tx,
            "creation_log_index": order.creation_log_index, "author": wallet.address, "content": content,
        }
        canonical = json.dumps(record, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
        digest = Web3.to_hex(Web3.keccak(text=canonical))
        Evidence.objects.create(id=record_id, author=wallet, content=content, digest=digest, **identity)
        return JsonResponse({"id": record_id, "evidence_hash": digest}, status=201)

    item = Evidence.objects.filter(
        **identity, digest=order.evidence_hash, author__address=order.dispute_opener,
    ).select_related("author").first()
    return JsonResponse({
        "onchain_hash": order.evidence_hash or None,
        "record": {
            "id": item.id, "content": item.content, "author": item.author.address, "created_at": item.created_at,
        } if item else None,
    })
