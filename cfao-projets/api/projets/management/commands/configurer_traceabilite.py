"""Activation explicite par depot entier; la desactivation purge le cache."""
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from projets.models import Depot, ObservationTraceabilite


class Command(BaseCommand):
    help = "Active ou desactive la conservation interne des observations GitHub."

    def add_arguments(self, parser):
        parser.add_argument("--depot", required=True, type=int)
        choix = parser.add_mutually_exclusive_group(required=True)
        choix.add_argument("--activer", action="store_true")
        choix.add_argument("--desactiver", action="store_true")

    @transaction.atomic
    def handle(self, *args, **options):
        depot = Depot.objects.select_for_update().filter(pk=options["depot"]).first()
        if not depot:
            raise CommandError("Depot introuvable")
        if options["activer"] and depot.chemin:
            raise CommandError("Observation reservee au depot entier")
        depot.traceabilite_active = options["activer"]
        depot.save(update_fields=["traceabilite_active"])
        if not depot.traceabilite_active:
            ObservationTraceabilite.objects.filter(depot=depot).delete()
        self.stdout.write("active" if depot.traceabilite_active else "desactive et purge")
