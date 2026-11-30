import re
from io import BytesIO
from uuid import uuid4

from django.core.files.base import ContentFile
from django.db import IntegrityError, transaction
from django.db.models import OuterRef, Q, Subquery
from django.http import JsonResponse
from PIL import Image, ImageOps, UnidentifiedImageError

from .http import ApiError, active_deployment, api, json_body, page, text_field, uint256, wallet_required
from .models import ChainListing, ListingDraft

CATEGORIES = {"Eletrônicos", "Mobilidade", "Fotografia", "Casa", "Música", "Games"}
CONDITIONS = {"Seminovo", "Usado", "Novo"}


def projected_drafts(deployment):
    listing = ChainListing.objects.filter(
        deployment=deployment, seller=OuterRef("seller__address"),
        creation_tx=OuterRef("publication_tx"), initial_price_wei=OuterRef("expected_price_wei"),
    ).order_by("pk")
    return ListingDraft.objects.filter(deployment=deployment).select_related("seller").annotate(
        chain_listing_id=Subquery(listing.values("onchain_id")[:1]),
        chain_status=Subquery(listing.values("status")[:1]),
        chain_price_wei=Subquery(listing.values("price_wei")[:1]),
    )


def serialized(draft):
    return {
        "id": draft.id, "listing_id": draft.chain_listing_id, "seller": draft.seller.address,
        "title": draft.title, "description": draft.description, "category": draft.category,
        "condition": draft.condition, "city": draft.city, "photo_url": draft.photo.url if draft.photo else None,
        "price_wei": draft.chain_price_wei or draft.expected_price_wei,
        "status": draft.chain_status or ("pending" if draft.publication_tx else "draft"),
        "publication_tx": draft.publication_tx, "created_at": draft.created_at,
    }


def metadata(data, draft=None):
    limits = {"title": 120, "description": 4000, "category": 32, "condition": 20, "city": 80}
    values = {field: text_field(data, field, limit) for field, limit in limits.items() if not draft or field in data}
    if ("category" in values and values["category"] not in CATEGORIES
        or "condition" in values and values["condition"] not in CONDITIONS):
        raise ApiError(400, "Categoria ou condição inválida.")
    if not draft or "price_wei" in data:
        price = uint256(data.get("price_wei"), positive=True)
        if draft and draft.publication_tx and price != draft.expected_price_wei:
            raise ApiError(409, "O preço on-chain é atualizado pela carteira do vendedor.")
        values["expected_price_wei"] = price
    return values


def own_draft(deployment, draft_id, request):
    seller = wallet_required(request)
    draft = projected_drafts(deployment).select_for_update(of=("self",)).filter(
        pk=draft_id, seller=seller,
    ).first()
    if draft is None:
        raise ApiError(404, "Anúncio não encontrado.")
    return draft


@api("GET", "POST")
def listings(request):
    deployment = active_deployment()
    drafts = projected_drafts(deployment)
    if request.method == "POST":
        seller = wallet_required(request)
        draft = ListingDraft.objects.create(
            deployment=deployment, seller=seller, **metadata(json_body(request)),
        )
        return JsonResponse(serialized(drafts.get(pk=draft.pk)), status=201)
    if request.GET.get("mine") == "1":
        drafts = drafts.filter(seller=wallet_required(request))
    else:
        drafts = drafts.filter(chain_status=ChainListing.Status.AVAILABLE)
    category = request.GET.get("category")
    if category:
        drafts = drafts.filter(category=category)
    query = request.GET.get("q", "").strip()[:100]
    if query:
        drafts = drafts.filter(Q(title__icontains=query) | Q(description__icontains=query) | Q(city__icontains=query))
    return page(request, drafts.order_by("-created_at", "pk"), serialized)


@api("GET", "PATCH")
def listing_detail(request, draft_id):
    deployment = active_deployment()
    drafts = projected_drafts(deployment)
    if request.method == "PATCH":
        with transaction.atomic():
            draft = own_draft(deployment, draft_id, request)
            changes = metadata(json_body(request), draft)
            for name, value in changes.items():
                setattr(draft, name, value)
            if changes:
                draft.save(update_fields=list(changes))
        return JsonResponse(serialized(drafts.get(pk=draft.pk)))
    draft = drafts.filter(pk=draft_id).first()
    if draft is None or (draft.chain_listing_id is None and draft.seller.user_id != request.user.pk):
        raise ApiError(404, "Anúncio não encontrado.")
    return JsonResponse(serialized(draft))


@api("POST")
def listing_publication(request, draft_id):
    deployment = active_deployment()
    tx_hash = text_field(json_body(request), "tx_hash", 66).lower()
    if not re.fullmatch(r"0x[0-9a-f]{64}", tx_hash):
        raise ApiError(400, "Hash de transação inválido.")
    try:
        with transaction.atomic():
            draft = own_draft(deployment, draft_id, request)
            if draft.chain_listing_id and draft.publication_tx != tx_hash:
                raise ApiError(409, "O anúncio já está associado a uma publicação confirmada.")
            draft.publication_tx = tx_hash
            draft.save(update_fields=["publication_tx"])
    except IntegrityError as exc:
        raise ApiError(409, "Essa transação já foi associada a outro anúncio da carteira.") from exc
    return JsonResponse(serialized(projected_drafts(deployment).get(pk=draft.pk)))


@api("POST")
def listing_photo(request, draft_id):
    deployment = active_deployment()
    with transaction.atomic():
        draft = own_draft(deployment, draft_id, request)
        upload = request.FILES.get("photo")
        if not upload or upload.size > 5 * 1024 * 1024:
            raise ApiError(400, "Envie uma foto de até 5 MB no campo photo.")
        buffer = BytesIO()
        try:
            with Image.open(upload) as image:
                if image.format not in {"JPEG", "PNG", "WEBP"} or image.width * image.height > 16_000_000:
                    raise ApiError(400, "Use JPEG, PNG ou WebP com até 16 megapixels.")
                ImageOps.exif_transpose(image).convert("RGB").save(buffer, format="JPEG", quality=88)
        except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError) as exc:
            raise ApiError(400, "O arquivo enviado não é uma imagem válida.") from exc
        previous = draft.photo.name
        storage = draft.photo.storage
        draft.photo.save(f"{uuid4()}.jpg", ContentFile(buffer.getvalue()), save=False)
        try:
            draft.save(update_fields=["photo"])
        except Exception:
            storage.delete(draft.photo.name)
            raise
        if previous:
            transaction.on_commit(lambda: storage.delete(previous), robust=True)
    return JsonResponse(serialized(draft))
