import json
from functools import wraps

from django.core.exceptions import RequestDataTooBig
from django.http import JsonResponse

from .chain import ChainError, configured_deployment
from .models import Wallet


class ApiError(Exception):
    def __init__(self, status, message):
        self.status = status
        self.message = message


def api(*methods):
    def decorate(view):
        @wraps(view)
        def wrapped(request, *args, **kwargs):
            if request.method not in methods:
                return JsonResponse(
                    {"error": "Método não permitido."}, status=405, headers={"Allow": ", ".join(methods)},
                )
            try:
                response = view(request, *args, **kwargs)
            except ApiError as exc:
                response = JsonResponse({"error": exc.message}, status=exc.status)
            except RequestDataTooBig:
                response = JsonResponse({"error": "Requisição excede o tamanho permitido."}, status=413)
            response["Cache-Control"] = "no-store"
            return response
        return wrapped
    return decorate


def json_body(request):
    if request.content_type != "application/json":
        raise ApiError(415, "Envie application/json.")
    try:
        data = json.loads(request.body)
    except (ValueError, UnicodeError) as exc:
        raise ApiError(400, "JSON inválido.") from exc
    if not isinstance(data, dict):
        raise ApiError(400, "Envie um objeto JSON.")
    return data


def text_field(data, field, limit, *, strip=True):
    value = data.get(field)
    if not isinstance(value, str):
        raise ApiError(400, f"{field} deve ser um texto.")
    value = value.strip() if strip else value
    if not value or len(value) > limit or "\0" in value:
        raise ApiError(400, f"{field} deve ter entre 1 e {limit} caracteres válidos.")
    try:
        value.encode("utf-8")
    except UnicodeEncodeError as exc:
        raise ApiError(400, f"{field} contém caracteres inválidos.") from exc
    return value


def uint256(value, *, positive=False):
    if (
        not isinstance(value, str) or not 1 <= len(value) <= 78
        or not value.isascii() or not value.isdecimal()
        or not int(positive) <= int(value) < 2**256
    ):
        raise ApiError(400, "Use uma string decimal válida no intervalo de uint256.")
    return str(int(value))


def user_required(request):
    from .demo_arbiter import can_use_account

    if not request.user.is_authenticated or not can_use_account(request.user):
        raise ApiError(401, "Entre na sua conta.")
    return request.user


def wallet_required(request):
    user = user_required(request)
    wallet = Wallet.objects.filter(user=user).first()
    if wallet is None:
        raise ApiError(409, "Vincule uma carteira à sua conta.")
    return wallet


def active_deployment():
    try:
        return configured_deployment(create=True)
    except ChainError as exc:
        raise ApiError(503, str(exc)) from exc


def page(request, rows, serialize):
    value = request.GET.get("page", "1")
    if not value.isascii() or not value.isdecimal() or len(value) > 6 or int(value) < 1:
        raise ApiError(400, "Página inválida.")
    number = int(value)
    size = 30
    offset = (number - 1) * size
    items = list(rows[offset:offset + size + 1])
    return JsonResponse({
        "items": [serialize(row) for row in items[:size]],
        "next_page": number + 1 if len(items) > size else None,
    })
