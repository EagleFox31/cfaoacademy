"""Cree ou remplace le mot de passe d'un compte du mode local.

    python manage.py mot_de_passe <identifiant> [--saisir]

Par defaut, en tire un et l'affiche une seule fois. `--saisir` le demande
au clavier, sans echo : jamais en argument, qui resterait dans
l'historique du shell et la liste des processus.
"""
import getpass

from django.core.management.base import BaseCommand, CommandError

from core.auth import comptes
from core.auth.identity import profil_connu


class Command(BaseCommand):
    help = "Cree ou remplace le mot de passe d'un compte (mode local)."

    def add_arguments(self, parser):
        parser.add_argument("identifiant")
        parser.add_argument("--saisir", action="store_true",
                            help="saisir le mot de passe au clavier (masque)")

    def handle(self, identifiant, saisir=False, **options):
        identifiant = identifiant.strip().lower()
        if not profil_connu(identifiant):
            raise CommandError(f"aucun profil local pour {identifiant}")
        if saisir:
            mot_de_passe = getpass.getpass("mot de passe : ")
            if getpass.getpass("confirmation : ") != mot_de_passe:
                raise CommandError("les deux saisies different")
        else:
            mot_de_passe = comptes.tirer_mot_de_passe()
        try:
            comptes.changer_mot_de_passe(identifiant, mot_de_passe, auteur="commande")
        except ValueError as e:
            raise CommandError(str(e)) from e
        if saisir:
            self.stdout.write(f"mot de passe de {identifiant} enregistre")
        else:
            self.stdout.write(f"nouveau mot de passe de {identifiant} : {mot_de_passe}")
