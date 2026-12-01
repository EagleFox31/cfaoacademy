"""Reactive un compte local hors de l'ecran (secours, mode local).

    python manage.py activer_compte <identifiant>

Pour le cas ou plus aucun superadmin actif ne peut se connecter. La trace
porte l'auteur « commande ».
"""
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from core.auth import comptes
from core.auth.identity import comptes_locaux


class Command(BaseCommand):
    help = "Reactive un compte local desactive (secours)."

    def add_arguments(self, parser):
        parser.add_argument("identifiant")

    def handle(self, identifiant, **options):
        if not settings.COMPTES_LOCAUX:
            raise CommandError("aucune base des comptes (COMPTES_LOCAUX)")
        identifiant = identifiant.strip().lower()
        etat = next((a for p, a in comptes_locaux()
                     if str(p.get("identifiant", "")).lower() == identifiant), None)
        if etat is None:
            raise CommandError(f"compte inconnu : {identifiant}")
        if etat:
            self.stdout.write(f"{identifiant} est deja actif")
            return
        comptes.activer_par_commande(identifiant)
        self.stdout.write(f"{identifiant} reactive")
