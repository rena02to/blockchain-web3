from time import sleep

from django.core.management.base import BaseCommand, CommandError
from requests.exceptions import RequestException
from web3.exceptions import Web3Exception

from marketplace.chain import ChainError, sync_chain
from marketplace.models import ChainListing, ChainOrder


class Command(BaseCommand):
    help = "Indexa os eventos do marketplace até o último bloco elegível."

    def add_arguments(self, parser):
        parser.add_argument("--batch-size", type=int, default=500)
        parser.add_argument("--watch", action="store_true")
        parser.add_argument("--interval", type=int, default=3)

    def handle(self, *args, **options):
        if options["batch_size"] < 1 or options["interval"] < 1:
            raise CommandError("O tamanho do lote e o intervalo devem ser positivos.")
        while True:
            try:
                count, block = sync_chain(options["batch_size"])
                if count or not options["watch"]:
                    self.stdout.write(f"{count} evento(s). Bloco indexado: {block}.")
            except (ChainError, ChainListing.DoesNotExist, ChainOrder.DoesNotExist, RequestException, Web3Exception) as exc:
                if not options["watch"]:
                    raise CommandError(str(exc)) from exc
                self.stderr.write(str(exc))
            if not options["watch"]:
                return
            sleep(options["interval"])
