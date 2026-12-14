"""L'historique du compte rendu partage d'une session : qui a change quoi, et quand.

Une ligne par enregistrement accepte, avec les seules rubriques changees
(avant, apres). Les textes longs sont tronques, les photos notees par leur
identifiant. Ajout seul : le modele refuse modification et suppression.
"""
import json

from .models import HistoriqueCompteRendu
from .stockage import revision_de
from .verrou import nom_de

# Ce que chaque poste reecrit a chaque envoi, sans que le compte rendu change.
TECHNIQUES = {"_id", "modifieLe", "revision", "ecrivain", "ecrivainCompte"}
LONGUEUR_MAX = 2000


def _court(v):
    """La valeur telle que gardee : photo par identifiant, texte tronque."""
    if isinstance(v, dict) and "id" in v:
        return v["id"]
    if isinstance(v, list):
        v = [_court(x) for x in v]
    if isinstance(v, str):
        return v if len(v) <= LONGUEUR_MAX else v[:LONGUEUR_MAX] + "…"
    if isinstance(v, (dict, list)) and len(json.dumps(v, ensure_ascii=False)) > LONGUEUR_MAX:
        return f"({len(json.dumps(v, ensure_ascii=False))} caracteres)"
    return v


def _a_plat(contenu, prefixe=""):
    plat = {}
    for cle, v in (contenu or {}).items():
        if not prefixe and cle in TECHNIQUES:
            continue
        chemin = f"{prefixe}{cle}"
        if isinstance(v, dict) and "id" not in v:
            plat.update(_a_plat(v, chemin + "."))  # un objet vide ne donne aucune ligne
        else:
            plat[chemin] = v
    return plat


def changements(avant, apres):
    """Les rubriques changees entre deux contenus, dans l'ordre des rubriques."""
    a, b = _a_plat(avant), _a_plat(apres)
    return [{"rubrique": r, "avant": _court(a.get(r)), "apres": _court(b.get(r))}
            for r in sorted(a.keys() | b.keys()) if a.get(r) != b.get(r)]


def noter(brouillon, user, avant):
    """Une ligne pour l'enregistrement accepte ; rien si seul le technique a change."""
    liste = changements(avant, brouillon.contenu)
    if liste:
        HistoriqueCompteRendu.objects.create(
            brouillon=brouillon, ident=brouillon.ident, revision=revision_de(brouillon.contenu),
            auteur=user.id, auteur_nom=nom_de(user), changements=liste)


def lire(brouillon):
    return [{"revision": h.revision, "auteur": h.auteur, "auteurNom": h.auteur_nom, "le": h.le.isoformat(),
             "rubriques": [c["rubrique"] for c in h.changements], "changements": h.changements}
            for h in HistoriqueCompteRendu.objects.filter(brouillon=brouillon).order_by("-le", "-pk")]
