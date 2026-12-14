"""Efface les photos que plus rien ne designe.

    python manage.py menage_photos              # essai : compte sans rien effacer
    python manage.py menage_photos --appliquer  # efface

Le stockage est adresse par empreinte : une meme image peut servir plusieurs
brouillons, l'historique ou un justificatif d'appel. Supprimer un brouillon
n'efface donc rien ; ce menage efface ensuite les fichiers (et lignes `Photo`)
qu'aucun brouillon, aucune ligne d'historique ni aucun justificatif ne cite.

Un delai de grace (`--jours`, 30 par defaut) protege la photo envoyee dont le
brouillon n'est pas encore enregistre (saisie hors ligne, file en attente).
"""
import re
import time
from datetime import timedelta

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

import photos
from comptes_rendus.models import Brouillon, HistoriqueCompteRendu, Photo, Presence

IDENT = re.compile(r"^[0-9a-f]{16}$")


def idents_cites(valeur):
    """Toute chaine au format d'un identifiant de photo, ou qu'elle soit.

    Large a dessein : garder une image de trop ne coute que de la place,
    en effacer une citee casse un compte rendu."""
    trouves = set()
    pile = [valeur]
    while pile:
        x = pile.pop()
        if isinstance(x, dict):
            pile.extend(x.values())
        elif isinstance(x, list):
            pile.extend(x)
        elif isinstance(x, str) and IDENT.match(x):
            trouves.add(x)
    return trouves


def references():
    cites = set()
    for contenu in Brouillon.objects.values_list("contenu", flat=True).iterator():
        cites |= idents_cites(contenu)
    for changements in HistoriqueCompteRendu.objects.values_list("changements", flat=True).iterator():
        cites |= idents_cites(changements)
    cites |= set(Presence.objects.exclude(justificatif="").values_list("justificatif", flat=True))
    return cites


def encore_citee(ident):
    """Relecture juste avant d'effacer : une ligne `Photo`, un brouillon,
    l'historique ou un justificatif qui la cite la garde."""
    return (Photo.objects.filter(ident=ident).exists()
            or Presence.objects.filter(justificatif=ident).exists()
            or Brouillon.objects.filter(contenu__icontains=ident).exists()
            or HistoriqueCompteRendu.objects.filter(changements__icontains=ident).exists())


class Command(BaseCommand):
    help = "Efface les photos qu'aucun brouillon, historique ni justificatif ne cite (essai par defaut)."

    def add_arguments(self, parser):
        parser.add_argument("--appliquer", action="store_true", help="Effacer pour de bon.")
        parser.add_argument("--jours", type=int, default=30, help="Delai de grace en jours (30).")

    def handle(self, *args, appliquer, jours, **_):
        if jours < 1:
            raise CommandError("le delai de grace est d'au moins un jour")
        limite = timezone.now() - timedelta(days=jours)
        limite_fichier = time.time() - jours * 86400
        bilan = {"lignes": 0, "fichiers": 0, "octets": 0}

        with transaction.atomic():
            cites = references()
            # Trie en Python : la liste des cites peut depasser la limite de
            # parametres d'une requete SQLite.
            a_effacer, gardees = [], set(cites)
            for pk, ident, cree_le in Photo.objects.values_list("pk", "ident", "cree_le").iterator():
                if ident in cites or cree_le >= limite:
                    gardees.add(ident)  # une ligne recente, meme d'un autre formateur, garde l'image
                else:
                    a_effacer.append(pk)
            bilan["lignes"] = len(a_effacer)
            if appliquer:
                for debut in range(0, len(a_effacer), 500):
                    Photo.objects.filter(pk__in=a_effacer[debut:debut + 500]).delete()

        dossier = photos.PERMANENT
        for chemin in sorted(dossier.glob("*")) if dossier.is_dir() else []:
            if not chemin.is_file() or chemin.suffix not in (".jpg", ".tmp"):
                continue
            stat = chemin.stat()
            if stat.st_mtime >= limite_fichier:
                continue
            if chemin.suffix == ".jpg" and (not IDENT.match(chemin.stem) or chemin.stem in gardees):
                continue
            bilan["fichiers"] += 1
            bilan["octets"] += stat.st_size
            if appliquer:
                self._effacer(chemin)

        prefixe = "" if appliquer else "[essai] "
        self.stdout.write(prefixe + f"lignes : {bilan['lignes']}, fichiers : {bilan['fichiers']}, "
                          f"Mo : {bilan['octets'] / 1_048_576:.1f}")

    def _effacer(self, chemin):
        # Revu juste avant : un envoi, un brouillon enregistre ou un justificatif
        # a pu la citer depuis le releve des references (revue P2-3).
        if chemin.suffix == ".jpg" and encore_citee(chemin.stem):
            return
        try:
            chemin.unlink(missing_ok=True)
        except OSError as erreur:
            self.stderr.write(f"{chemin.name} non efface : {erreur}")
