"""Vérification opérateur de l'observation de révision, sans écriture métier."""
import json

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from projets import traceability_runtime as runtime
from projets.models import Depot


class Command(BaseCommand):
    help = "Vérifie une révision attendue dans un environnement, sans activer la collecte."

    def add_arguments(self, parser):
        parser.add_argument("--depot", type=int, required=True)
        parser.add_argument("--revision", required=True, help="SHA complet de la release à vérifier")
        parser.add_argument("--environnement", required=True, help="Identifiant attendu, saisi indépendamment")
        parser.add_argument("--cible", action="append", required=True,
                            help="MODULE=SERVICE[,SERVICE], répétable ; périmètre attendu de la release")

    def handle(self, *args, **options):
        revision = options["revision"]
        environment = options["environnement"]
        if not runtime.SHA.fullmatch(revision):
            raise CommandError("SHA attendu invalide : 40 caractères hexadécimaux minuscules.")
        if not environment or environment != settings.SUPERVISION_TRACEABILITY_ENVIRONMENT:
            raise CommandError("L'environnement attendu ne correspond pas à la configuration du lecteur.")

        try:
            depot = Depot.objects.get(pk=options["depot"])
        except Depot.DoesNotExist as exc:
            raise CommandError("Dépôt introuvable.") from exc
        if depot.chemin:
            raise CommandError("Vérification réservée au dépôt entier.")

        try:
            expected = {}
            for target in options["cible"]:
                module, sep, services = target.partition("=")
                if not sep or module in expected:
                    raise ValueError("Invalid selector")
                expected[module] = services.split(",")
            expected = runtime.normaliser_cibles(expected)
            configured = runtime.cibles(depot)
        except (TypeError, ValueError, AttributeError) as exc:
            raise CommandError("Sélecteur de cibles invalide.") from exc
        if not expected or expected != configured:
            raise CommandError("Le périmètre attendu diffère des cibles configurées.")

        result = runtime.lire(depot, revision)
        modules = result.get("modules", [])
        passed = (result.get("etat") == "observe"
                  and result.get("environnement") == environment
                  and {m.get("module") for m in modules} == set(expected)
                  and len(modules) == len(expected)
                  and all(m.get("etat") == "correspond" and m.get("runtime_ok") is True for m in modules))
        report = {
            "version": 1, "checked_at": timezone.now().isoformat(), "depot": depot.plein_nom,
            "environnement_attendu": environment, "revision_attendue": revision, "cibles": expected,
            "etat_lecture": result.get("etat"), "modules": modules, "revision_confirmee": bool(passed),
            "availability": "unverified",
        }
        self.stdout.write(json.dumps(report, ensure_ascii=False, sort_keys=True))
        if not passed:
            raise CommandError("Observation de révision non conforme. Aucune activation effectuée.")
