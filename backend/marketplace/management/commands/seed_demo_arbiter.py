from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from requests.exceptions import RequestException
from web3.exceptions import Web3Exception

from marketplace.demo_arbiter import assign_demo_arbiter, demo_arbiter_enabled, ensure_demo_wallet
from marketplace.http import ApiError


class Command(BaseCommand):
    help = "Prepara a conta admin de demonstração no Hardhat local."

    def add_arguments(self, parser):
        parser.add_argument("--startup", action="store_true")

    def handle(self, *args, **options):
        if not demo_arbiter_enabled():
            return
        try:
            wallet = ensure_demo_wallet()
            if not settings.BLOCK_TRADE_CONTRACT_ADDRESS and options["startup"]:
                self.stdout.write("Conta de árbitro pronta. Aguardando a configuração do contrato Hardhat.")
                return
            assign_demo_arbiter(wallet)
        except (ApiError, RequestException, Web3Exception) as exc:
            detail = exc.message if isinstance(exc, ApiError) else "Não foi possível concluir a operação no RPC Hardhat."
            if not options["startup"]:
                raise CommandError(detail) from exc
            self.stderr.write(self.style.WARNING(f"Conta de árbitro aguardando configuração. {detail}"))
            return
        self.stdout.write(self.style.SUCCESS(f"Árbitro Hardhat configurado. Carteira {wallet.address}"))
