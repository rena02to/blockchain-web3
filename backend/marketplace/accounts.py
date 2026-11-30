import re
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model, login, logout
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import ensure_csrf_cookie
from eth_account import Account
from eth_account.messages import encode_defunct
from eth_keys.exceptions import BadSignature
from web3 import Web3

from .http import ApiError, api, json_body, text_field, user_required
from .models import Wallet, WalletChallenge

User = get_user_model()


def account_data(user):
    from .demo_arbiter import can_use_account

    if not user.is_authenticated or not can_use_account(user):
        return None
    wallet = Wallet.objects.filter(user=user).first()
    return {
        "id": user.pk, "name": user.first_name, "email": user.email,
        "wallet_address": wallet.address if wallet else None,
        "managed_wallet": bool(wallet and wallet.encrypted_key),
    }


@api("GET")
@ensure_csrf_cookie
def session(request):
    return JsonResponse({"user": account_data(request.user)})


@api("POST")
def register(request):
    data = json_body(request)
    email = text_field(data, "email", 150).lower()
    name = text_field(data, "name", 150)
    password = text_field(data, "password", 128, strip=False)
    user = User(username=email, email=email, first_name=name)
    try:
        validate_email(email)
        validate_password(password, user)
    except ValidationError as exc:
        raise ApiError(400, " ".join(exc.messages)) from exc
    user.set_password(password)
    from .wallet_chain import create_managed_wallet, managed_wallets_enabled

    try:
        with transaction.atomic():
            user.save()
            if managed_wallets_enabled():
                create_managed_wallet(user)
    except IntegrityError as exc:
        raise ApiError(409, "Já existe uma conta com esse e-mail.") from exc
    login(request, user)
    return JsonResponse({"user": account_data(user)}, status=201)


@api("POST")
def sign_in(request):
    from .demo_arbiter import can_use_account

    data = json_body(request)
    identity = text_field(data, "email", 150).lower()
    password = text_field(data, "password", 128, strip=False)
    user = authenticate(request, username=identity, password=password)
    if user is None or not can_use_account(user):
        raise ApiError(401, "Usuário, e-mail ou senha inválidos.")
    login(request, user)
    return JsonResponse({"user": account_data(user)})


@api("POST")
def sign_out(request):
    logout(request)
    return JsonResponse({"user": None})


@api("POST")
def wallet_challenge(request):
    user = user_required(request)
    address = text_field(json_body(request), "address", 42).lower()
    if not re.fullmatch(r"0x[0-9a-f]{40}", address) or int(address, 16) == 0:
        raise ApiError(400, "Endereço Ethereum inválido.")
    if Wallet.objects.filter(user=user).exclude(address=address).exists():
        raise ApiError(409, "A conta já tem outra carteira vinculada.")
    expires_at = timezone.now() + timedelta(minutes=5)
    message = (
        f"Block Trade - Vincular carteira\n\n"
        f"Domínio: {request.get_host()}\n"
        f"Carteira: {Web3.to_checksum_address(address)}\n"
        f"Rede: {settings.BLOCK_TRADE_CHAIN_ID}\n"
        f"Conta: {user.pk}\n"
        f"Nonce: {secrets.token_hex(16)}\n"
        f"Válido até: {expires_at.isoformat()}"
    )
    WalletChallenge.objects.update_or_create(
        user=user, defaults={
            "session_key": request.session.session_key, "address": address,
            "message": message, "expires_at": expires_at,
        },
    )
    return JsonResponse({"message": message, "expires_at": expires_at})


@api("POST")
def wallet_verify(request):
    user = user_required(request)
    signature = text_field(json_body(request), "signature", 132)
    if not re.fullmatch(r"0x[0-9a-fA-F]{130}", signature):
        raise ApiError(400, "Assinatura Ethereum inválida.")
    try:
        with transaction.atomic():
            challenge = WalletChallenge.objects.select_for_update().filter(
                user=user, session_key=request.session.session_key, expires_at__gt=timezone.now(),
            ).first()
            if challenge is None:
                raise ApiError(400, "Solicite um novo desafio de assinatura.")
            try:
                recovered = Account.recover_message(
                    encode_defunct(text=challenge.message), signature=signature,
                ).lower()
            except (ValueError, BadSignature) as exc:
                raise ApiError(400, "Assinatura Ethereum inválida.") from exc
            if recovered != challenge.address:
                raise ApiError(400, "A assinatura não corresponde à carteira informada.")
            wallet, _ = Wallet.objects.get_or_create(user=user, defaults={"address": recovered})
            if wallet.address != recovered:
                raise ApiError(409, "A conta já tem outra carteira vinculada.")
            challenge.delete()
    except IntegrityError as exc:
        raise ApiError(409, "Essa carteira já pertence a outra conta.") from exc
    return JsonResponse({"user": account_data(user)})
