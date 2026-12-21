"""Export an internal observation through the existing GitHub reader."""
import json
from django.core.management.base import BaseCommand, CommandError
from projets.github import ErreurGitHub
from projets.models import Depot
from projets.traceability_observation import observer


class Command(BaseCommand):
    help = "Exporte une observation GitHub interne v1 en lecture seule."

    def add_arguments(self, parser):
        parser.add_argument("--depot", required=True, type=int)

    def handle(self, *args, **options):
        try:
            depot = Depot.objects.get(pk=options["depot"])
            result = observer(depot)
        except (Depot.DoesNotExist, ErreurGitHub, ValueError) as exc:
            raise CommandError(str(exc)) from exc
        self.stdout.write(json.dumps(result, ensure_ascii=False))
