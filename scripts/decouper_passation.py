"""Découpe une passation trop grosse en un index court et des archives versionnées.

Usage (stdlib seule) :
    python -I scripts/decouper_passation.py PASSATION-<session>.md            # aperçu, rien n'est écrit
    python -I scripts/decouper_passation.py PASSATION-<session>.md --appliquer

Règles :
- ne traite que le fichier passé en argument (une passation par session) ;
- lecture et écriture en UTF-8 sans BOM ;
- découpage par section « ## » ; chaque section est datée par la première date jj/mm de son
  titre, une section sans date prend la date de la section datée qui la précède (ou, en tête
  de fichier, de la suivante) ; le fichier n'a pas besoin d'être chronologique ;
- les jours sont regroupés en versions d'au plus --cible-ko (un jour plus gros reste seul) ;
- avant toute écriture : copie intégrale dans --sauvegarde, contrôle que les lignes
  archivées + gardées = lignes d'origine, sinon arrêt sans rien écrire ;
- les archives existantes (…-vN.md) ne sont jamais réécrites : la numérotation continue ;
- sur un fichier déjà indexé (marqueur INDEX), le tableau des versions est conservé et
  complété, et les sections sans date restent dans l'index (état courant rédigé par la session) ;
- l'index généré est un squelette : la session propriétaire rédige l'état courant.

Limite connue : les dates sont triées par (mois, jour), sans année.
"""
from __future__ import annotations

import argparse
import re
import shutil
import sys
import tempfile
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path

ENC = "utf-8"
MARQUEUR = "<!-- index-passation -->"
TITRE_VERSIONS = "## Versions"
DATE = re.compile(r"(?<!\d)(\d{1,2})/(\d{1,2})(?!\d)")
LIGNE_VERSION = re.compile(r"^\| \[v(\d+)\]")
TENUE = (
    "> **Lire ce fichier seul à la reprise.** Ouvrir une archive uniquement pour un point précis "
    "(grep d'abord, jamais en entier).\n"
    "> **Tenue du fichier** : garder cet index < ~80 lignes. Le détail du jour va dans l'archive "
    "de la version en cours ; ici, seulement l'état et la prochaine action. Quand une archive "
    "dépasse ~40 Ko ou qu'un nouveau jour commence, ouvrir la version suivante et l'ajouter au tableau."
)


@dataclass
class Section:
    lignes: list[str]
    date: tuple[int, int] | None = None  # (mois, jour)

    @property
    def titre(self) -> str:
        return re.sub(r"^(#+\s*|~~|\*\*)+", "", self.lignes[0]).strip()

    @property
    def taille(self) -> int:
        return sum(len(l.encode(ENC)) + 1 for l in self.lignes)


@dataclass
class Version:
    numero: int
    sections: list[Section] = field(default_factory=list)

    @property
    def taille(self) -> int:
        return sum(s.taille for s in self.sections)

    @property
    def nb_lignes(self) -> int:
        return sum(len(s.lignes) for s in self.sections)

    @property
    def periode(self) -> str:
        dates = sorted({s.date for s in self.sections if s.date})
        if not dates:
            return "sans date"
        fmt = lambda d: f"{d[1]:02d}/{d[0]:02d}"  # noqa: E731
        return fmt(dates[0]) if len(dates) == 1 else f"{fmt(dates[0])} → {fmt(dates[-1])}"


def lire(chemin: Path) -> list[str]:
    texte = chemin.read_bytes().decode(ENC)
    if texte.startswith("﻿"):
        texte = texte[1:]
    lignes = texte.replace("\r\n", "\n").split("\n")
    if lignes and lignes[-1] == "":
        lignes.pop()
    return lignes


def ecrire(chemin: Path, lignes: list[str]) -> None:
    chemin.write_bytes(("\n".join(lignes) + "\n").encode(ENC))


def date_de(titre: str) -> tuple[int, int] | None:
    for m in DATE.finditer(titre):
        jour, mois = int(m.group(1)), int(m.group(2))
        if 1 <= jour <= 31 and 1 <= mois <= 12:
            return (mois, jour)
    return None


def decouper(lignes: list[str]) -> tuple[list[str], list[Section]]:
    """En-tête (avant le premier « ## ») et sections ; les « ### » restent dans leur section."""
    entete: list[str] = []
    sections: list[Section] = []
    for ligne in lignes:
        if ligne.startswith("## "):
            sections.append(Section([ligne]))
        elif sections:
            sections[-1].lignes.append(ligne)
        else:
            entete.append(ligne)
    return entete, sections


DEBUT_BLOC = re.compile(r"^(### |(~~)?\*\*[^\n]{0,80}?(?<!\d)\d{1,2}/\d{1,2}(?!\d))")


def fractionner(section: Section, cible: int) -> list[Section]:
    """Section plus grosse que la cible : coupée à ses « ### » et à ses paragraphes en gras datés
    (« **26/11 — … ** »). Le titre « ## » reste dans le premier morceau ; aucune ligne ajoutée."""
    if section.taille <= cible:
        return [section]
    morceaux = [Section([section.lignes[0]])]
    for ligne in section.lignes[1:]:
        if DEBUT_BLOC.match(ligne):
            morceaux.append(Section([ligne]))
        else:
            morceaux[-1].lignes.append(ligne)
    return morceaux


def dater(sections: list[Section]) -> None:
    precedente = None
    for s in sections:
        s.date = date_de(s.titre) or precedente
        precedente = s.date
    suivante = None
    for s in reversed(sections):
        if s.date is None:
            s.date = suivante
        suivante = s.date


def grouper(sections: list[Section], premier: int, cible: int) -> list[Version]:
    par_jour: dict[tuple[int, int] | None, list[Section]] = {}
    for s in sections:  # ordre du fichier conservé dans un même jour
        par_jour.setdefault(s.date, []).append(s)
    jours = sorted(par_jour, key=lambda d: (d is not None, d or (0, 0)))
    versions: list[Version] = []
    for jour in jours:
        bloc = par_jour[jour]
        taille = sum(s.taille for s in bloc)
        if not versions or (versions[-1].sections and versions[-1].taille + taille > cible):
            versions.append(Version(premier + len(versions)))
        versions[-1].sections.extend(bloc)
    return versions


def resume(version: Version, longueur: int = 160) -> str:
    titres = "; ".join(re.sub(r"\s+", " ", s.titre).replace("|", "/") for s in version.sections)
    return titres if len(titres) <= longueur else titres[: longueur - 1] + "…"


@dataclass
class Plan:
    source: Path
    prefixe: str
    entete: list[str]
    gardees: list[Section]
    lignes_versions: list[str]
    versions: list[Version]
    nb_origine: int

    def archive(self, v: Version) -> Path:
        return self.source.with_name(f"{self.prefixe}-v{v.numero}.md")

    def controle(self) -> int:
        """Lignes d'en-tête + sections gardées + sections archivées : doit égaler l'origine."""
        return (
            len(self.entete)
            + sum(len(s.lignes) for s in self.gardees)
            + sum(v.nb_lignes for v in self.versions)
        )


def planifier(source: Path, cible_ko: int) -> Plan:
    if not re.fullmatch(r"PASSATION(-.+)?\.md", source.name) or re.search(r"-v\d+\.md$", source.name):
        raise SystemExit(f"Refus : {source.name} n'est pas une passation de session (ni une archive).")
    lignes = lire(source)
    entete, sections = decouper(lignes)
    prefixe = source.stem
    existantes = [int(m.group(1)) for p in source.parent.glob(f"{prefixe}-v*.md")
                  if (m := re.fullmatch(rf"{re.escape(prefixe)}-v(\d+)\.md", p.name))]
    premier = max(existantes, default=0) + 1

    indexe = MARQUEUR in entete
    gardees: list[Section] = []
    lignes_versions: list[str] = []
    a_archiver: list[Section] = []
    for s in sections:
        if indexe and s.lignes[0].startswith(TITRE_VERSIONS):
            gardees.append(s)  # compté au contrôle, régénéré à l'écriture
            lignes_versions = [l for l in s.lignes if LIGNE_VERSION.match(l)]
        elif indexe and date_de(s.titre) is None:
            gardees.append(s)
        else:
            a_archiver.extend(fractionner(s, cible_ko * 1024))
    dater(a_archiver)
    versions = grouper(a_archiver, premier, cible_ko * 1024) if a_archiver else []
    return Plan(source, prefixe, entete, gardees, lignes_versions, versions, len(lignes))


def index(plan: Plan) -> list[str]:
    session = plan.prefixe.removeprefix("PASSATION").lstrip("-") or "principale"
    entete = [l for l in plan.entete if l.strip() != MARQUEUR]
    while entete and not entete[-1].strip():
        entete.pop()
    if not entete or not entete[0].startswith("# "):
        entete = [f"# Passation — session {session} — INDEX", ""] + entete
    elif "INDEX" not in entete[0]:
        entete[0] = entete[0] + " — INDEX"
    sortie = [MARQUEUR] + entete
    if not any("Tenue du fichier" in l for l in entete):
        sortie += TENUE.split("\n")
    sortie += ["", "## Versions (archives figées)", "| Version | Période | Contenu |", "|---|---|---|"]
    sortie += plan.lignes_versions
    for v in plan.versions:
        nom = plan.archive(v).name
        sortie.append(f"| [v{v.numero}]({nom}) | {v.periode} | {resume(v)} |")
    autres = [s for s in plan.gardees if not s.lignes[0].startswith(TITRE_VERSIONS)]
    if autres:
        for s in autres:
            sortie += [""] + s.lignes
    else:
        sortie += [
            "",
            "## État courant",
            "> À rédiger par la session propriétaire : branches, worktrees, ce qui est commité ou non.",
            "",
            "## Prochaine action (ordre)",
            "> À rédiger par la session propriétaire.",
            "",
            "## Repères permanents",
            "> À rédiger : commandes de test, pièges, décisions encore valables.",
        ]
    return sortie


def appliquer(plan: Plan, sauvegarde: Path) -> Path:
    if plan.controle() != plan.nb_origine:
        raise SystemExit(f"Arrêt : contrôle {plan.controle()} lignes ≠ origine {plan.nb_origine}, rien écrit.")
    for v in plan.versions:
        if plan.archive(v).exists():
            raise SystemExit(f"Arrêt : {plan.archive(v).name} existe déjà, rien écrit.")
    sauvegarde.mkdir(parents=True, exist_ok=True)
    copie = sauvegarde / f"{plan.source.stem}-{datetime.now():%Y%m%d-%H%M%S-%f}.md"
    if copie.exists():
        raise SystemExit(f"Arrêt : la sauvegarde {copie} existe déjà, rien écrit.")
    shutil.copy2(plan.source, copie)
    if copie.read_bytes() != plan.source.read_bytes():
        raise SystemExit("Arrêt : la copie de sauvegarde diffère de l'origine, rien écrit.")
    ecrites: list[Path] = []
    try:
        for v in plan.versions:
            corps = [l for s in v.sections for l in s.lignes]
            ecrire(plan.archive(v), [
                f"# {plan.prefixe} — archive v{v.numero} : {v.periode}",
                "",
                f"> Archive figée ({datetime.now():%d/%m/%Y}). Ne pas réécrire ; "
                f"l'état courant est dans {plan.source.name}.",
                "",
            ] + corps)
            ecrites.append(plan.archive(v))
            if lire(plan.archive(v))[4:] != corps:
                raise RuntimeError(f"relecture de {plan.archive(v).name} différente")
        ecrire(plan.source, index(plan))
    except Exception as exc:  # retour à l'état initial
        for p in ecrites:
            p.unlink(missing_ok=True)
        shutil.copy2(copie, plan.source)
        raise SystemExit(f"Arrêt : {exc} ; origine restaurée depuis {copie}.") from exc
    return copie


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("passation", type=Path)
    ap.add_argument("--appliquer", action="store_true", help="écrire (sinon aperçu seul)")
    ap.add_argument("--cible-ko", type=int, default=50, help="taille visée par archive (défaut 50)")
    ap.add_argument("--seuil-ko", type=int, default=80, help="ne rien faire sous cette taille (défaut 80)")
    ap.add_argument("--sauvegarde", type=Path,
                    default=Path(tempfile.gettempdir()) / "passations-sauvegardes",
                    help="dossier de la copie intégrale (le scratchpad de la session)")
    args = ap.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):  # console Windows en cp1252 : « → », « … »
        sys.stdout.reconfigure(encoding=ENC, errors="replace")

    source = args.passation.resolve()
    if not source.is_file():
        raise SystemExit(f"Introuvable : {source}")
    ko = source.stat().st_size / 1024
    if ko < args.seuil_ko:
        print(f"{source.name} : {ko:.0f} Ko < seuil {args.seuil_ko} Ko, rien à faire.")
        return 0
    plan = planifier(source, args.cible_ko)
    if not plan.versions:
        print(f"{source.name} : aucune section datée à archiver.")
        return 0
    print(f"{source.name} : {ko:.0f} Ko, {plan.nb_origine} lignes → {len(plan.versions)} archive(s)")
    for v in plan.versions:
        print(f"  {plan.archive(v).name:<40} {v.periode:<16} {v.taille / 1024:>6.0f} Ko "
              f"{len(v.sections):>3} sections")
    print(f"  contrôle : {plan.controle()} / {plan.nb_origine} lignes")
    if not args.appliquer:
        print("Aperçu seul : relancer avec --appliquer pour écrire.")
        return 0
    copie = appliquer(plan, args.sauvegarde)
    print(f"Écrit. Sauvegarde : {copie}. Rédiger l'état courant dans l'index.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
