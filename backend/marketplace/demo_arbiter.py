from uuid import NAMESPACE_URL, uuid5

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction
from web3 import Web3
from web3.constants import ADDRESS_ZERO

from .http import ApiError, active_deployment
from .models import Deployment, Wallet, WalletAction
from .wallet_chain import (
    create_managed_wallet, execute_action, local_contract, managed_wallets_enabled, prepare_action, refresh_index, submit_action,
)

DEMO_USERNAME = "admin"
DEMO_EMAIL = "arbitro-hardhat@example.invalid"


def demo_arbiter_enabled():
    return settings.BLOCK_TRADE_DEMO_ARBITER and managed_wallets_enabled()


def is_demo_arbiter(user):
    return user.username == DEMO_USERNAME and user.email == DEMO_EMAIL


def can_use_account(user):
    return not is_demo_arbiter(user) or demo_arbiter_enabled()


@transaction.atomic
def ensure_demo_wallet():
    users = get_user_model().objects.select_for_update()
    user, created = users.get_or_create(
        username=DEMO_USERNAME, defaults={"email": DEMO_EMAIL, "first_name": "Árbitro Hardhat", "is_superuser": True},
    )
    if not is_demo_arbiter(user) or not user.is_active:
        raise ApiError(409, "O usuário admin já pertence a outra conta ou está inativo.")
    if created:
        user.set_password("admin")
        user.save(update_fields=["password"])
    wallet = Wallet.objects.filter(user=user).first()
    if wallet and not wallet.encrypted_key:
        raise ApiError(409, "A conta de árbitro já tem uma carteira externa.")
    if not (user.is_staff and user.is_superuser):
        user.is_staff = True
        user.is_superuser = True
        user.save(update_fields=["is_staff", "is_superuser"])
    return wallet or create_managed_wallet(user)


def nominate_arbiter(deployment, wallet, web3, contract):
    target = Web3.to_checksum_address(wallet.address)
    with transaction.atomic():
        Deployment.objects.select_for_update().get(pk=deployment.pk)
        owner = contract.functions.owner().call()
        if owner == target:
            return False
        pending = contract.functions.pendingOwner().call()
        if pending == target:
            return True
        if pending != ADDRESS_ZERO or owner != web3.eth.accounts[0]:
            raise ApiError(409, "O contrato já tem outro árbitro ou uma transferência pendente.")
        if WalletAction.objects.filter(deployment=deployment, sender__iexact=owner, succeeded__isnull=True).exists():
            raise ApiError(409, "A carteira inicial do Hardhat tem uma operação pendente.")
        tx = contract.functions.transferOwnership(target).transact({"from": owner})
        if web3.eth.wait_for_transaction_receipt(tx, timeout=12)["status"] != 1:
            raise ApiError(409, "A indicação da carteira do árbitro falhou.")
        return True


def assign_demo_arbiter(wallet):
    web3, contract = local_contract()
    deployment = active_deployment()
    if nominate_arbiter(deployment, wallet, web3, contract):
        deploy_hash = Web3.to_hex(web3.eth.get_block(deployment.deploy_block)["hash"])
        identifier = f"block-trade:{deployment.address}:{deploy_hash}:{wallet.address}"
        target = Web3.to_checksum_address(wallet.address)
        if web3.eth.get_balance(target) == 0:
            execute_action(wallet, {"kind": "fund", "request_id": str(uuid5(NAMESPACE_URL, identifier + ":fund"))})
        action = prepare_action(
            wallet, uuid5(NAMESPACE_URL, identifier + ":accept"), "accept_owner", {}, web3, contract,
        )
        receipt = submit_action(action, web3)
        if not receipt.succeeded or contract.functions.owner().call() != target:
            raise ApiError(409, "A carteira de teste ainda não aceitou a administração do contrato.")
    refresh_index()
