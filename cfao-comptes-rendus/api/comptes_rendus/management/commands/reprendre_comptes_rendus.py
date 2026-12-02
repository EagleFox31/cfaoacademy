"""Rattache les anciens comptes rendus aux sessions du referentiel (D10).

Sans option : essai a blanc, rien n'est ecrit, le rapport s'affiche.
`--rapport FICHIER` l'enregistre en JSON. `--appliquer` rattache ou marque
« hors referentiel » et enregistre ce qui a ete fait dans le rapport ;
`--annuler FICHIER` defait un rapport applique.

Procedure : sauvegarde de la base, essai, lecture du rapport, puis
application sur go explicite.
"""
import json
from collections import Counter
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError

from comptes_rendus import reprise


class Command(BaseCommand):
    help = "Rattache les anciens comptes rendus aux sessions du referentiel (essai a blanc par defaut)."

    def add_arguments(self, parser):
        parser.add_argument("--appliquer", action="store_true", help="Ecrire (sinon : essai a blanc).")
        parser.add_argument("--rapport", help="Fichier JSON ou enregistrer le rapport.")
        parser.add_argument("--annuler", metavar="RAPPORT", help="Defaire un rapport applique.")

    def handle(self, *args, appliquer, rapport, annuler, **_):
        if annuler:
            if appliquer:
                raise CommandError("--annuler et --appliquer s'excluent.")
            try:
                lignes = json.loads(Path(annuler).read_text(encoding="utf-8"))["lignes"]
            except (OSError, ValueError, KeyError, TypeError) as exc:
                raise CommandError(f"Rapport illisible : {exc}")
            self.stdout.write(f"{reprise.annuler(lignes)} compte(s) rendu(s) remis dans leur etat d'avant la reprise.")
            return

        lignes = reprise.examiner()
        if appliquer:
            lignes = reprise.appliquer(lignes)
        prefixe = "" if appliquer else "[essai] "
        for l in lignes:
            cible = f"session {l['numero']}" if l["decision"] == reprise.RATTACHE else f"hors referentiel : {l['motif']}"
            self.stdout.write(f"{prefixe}{l['ident']} ({l['owner']}) {l['code'] or '—'} "
                              f"{l['debut'] or '?'} -> {cible}")
        compte = Counter(l["decision"] for l in lignes)
        self.stdout.write(f"{prefixe}rattaches : {compte[reprise.RATTACHE]}, "
                          f"hors referentiel : {compte[reprise.HORS]}")
        if rapport:
            Path(rapport).write_text(json.dumps({"applique": appliquer, "lignes": lignes},
                                                ensure_ascii=False, indent=2), encoding="utf-8")
            self.stdout.write(f"Rapport : {rapport}")
