"""Export an internal observation through the existing GitHub reader."""
import json
from django.core.management.base import BaseCommand, CommandError
from traceability_v1.observation import validate_snapshot
from projets.github import ErreurGitHub
from projets.models import Depot, ObservationTraceabilite
from projets.traceability_observation import observer


class Command(BaseCommand):
    help = "Exporte une observation GitHub interne v1 en lecture seule."

    def add_arguments(self, parser):
        parser.add_argument("--depot", required=True, type=int)
        parser.add_argument("--stockee", action="store_true")

    def handle(self, *args, **options):
        try:
            depot = Depot.objects.get(pk=options["depot"])
            if options["stockee"]:
                observation = ObservationTraceabilite.objects.filter(depot=depot).first()
                if not depot.traceabilite_active or depot.chemin or not observation or not observation.dernier_succes:
                    raise CommandError("Aucune observation stockee disponible")
                validate_snapshot(observation.snapshot, depot.plein_nom)
                result = dict(observation.snapshot, observed_at=observation.dernier_succes.isoformat())
            else:
                result = observer(depot)
        except (Depot.DoesNotExist, ErreurGitHub, ValueError) as exc:
            raise CommandError(str(exc)) from exc
        self.stdout.write(json.dumps(result, ensure_ascii=False))
