"""Reprise des anciens comptes rendus dans le referentiel (D10).

Un ancien brouillon, ecrit avant le referentiel, n'est lie a aucune session.
`examiner` cherche pour chacun la session de meme code de formation et de
memes dates ; `appliquer` le rattache, ou le marque « hors referentiel »
avec le motif. Rien n'est rattache au hasard : plusieurs sessions possibles,
une session deja pourvue, deux comptes rendus pour la meme session ou un
stagiaire non inscrit laissent le brouillon hors referentiel.

Le brouillon garde son auteur (`owner`), son statut et son contenu : seuls
`sessionId` (ou `horsReferentiel`) et la revision changent. La revision
avance pour que la copie d'un poste, perimee, cede la place a la version
reprise au lieu de l'ecraser. `annuler` defait ce qu'un rapport a applique.
"""
from collections import defaultdict

from django.db import transaction

from . import import_referentiel, referentiel
from .models import Brouillon
from .stockage import revision_de

RATTACHE, HORS = "rattache", "hors_referentiel"
ECRIVAIN = "reprise-referentiel"


def _code(texte):
    return import_referentiel.normaliser(str(texte or "")).upper()


def _jour(texte):
    return str(texte or "")[:10]


def _a_examiner(b):
    """Ancien brouillon a rattacher : ni lie, ni hors catalogue, ni deja examine."""
    c = b.contenu if isinstance(b.contenu, dict) else {}
    if b.session_id or referentiel.session_liee(c) or c.get("horsCatalogue") is True:
        return False
    return not c.get("horsReferentiel")


def _ligne(b, session=None, motif=""):
    c = b.contenu
    return {"brouillon": b.pk, "ident": b.ident, "owner": b.owner,
            "code": c.get("codeFormation") or "", "debut": _jour(c.get("debut")), "fin": _jour(c.get("fin")),
            "intitule": c.get("intitule") or "",
            "decision": RATTACHE if session else HORS,
            "session": session.pk if session else None, "numero": session.numero if session else "",
            "motif": motif, "ancienSessionId": c.get("sessionId"),
            "ancienNumeroSession": c.get("numeroSession"), "ancienEcrivain": c.get("ecrivain")}


def examiner():
    """Le rapport, sans rien ecrire : une ligne par ancien brouillon."""
    sessions = defaultdict(list)
    for s in referentiel._sessions().filter(formation__isnull=False):
        sessions[(_code(s.formation.code), s.debut.isoformat(), s.fin.isoformat())].append(s)
    pourvues = set(Brouillon.objects.filter(session__isnull=False).values_list("session_id", flat=True))

    lignes, par_session = [], defaultdict(list)
    for b in Brouillon.objects.order_by("modifie_le", "pk"):
        if not _a_examiner(b):
            continue
        c = b.contenu
        cle = (_code(c.get("codeFormation")), _jour(c.get("debut")), _jour(c.get("fin")))
        if not all(cle):
            lignes.append(_ligne(b, motif="code de formation ou dates manquants"))
            continue
        trouvees = sessions.get(cle, [])
        if not trouvees:
            lignes.append(_ligne(b, motif="aucune session de même code et mêmes dates"))
        elif len(trouvees) > 1:
            numeros = ", ".join(s.numero for s in trouvees)
            lignes.append(_ligne(b, motif=f"plusieurs sessions possibles : {numeros}"))
        elif trouvees[0].pk in pourvues:
            lignes.append(_ligne(b, motif=f"la session {trouvees[0].numero} a déjà son compte rendu"))
        elif b.owner not in referentiel.formateurs_ids(trouvees[0]):
            # Rattache, le brouillon ne serait plus lisible que par les animateurs :
            # un auteur qui n'anime pas la session (ou une copie de l'equipe
            # technique) perdrait son propre compte rendu.
            lignes.append(_ligne(b, motif=f"l'auteur n'anime pas la session {trouvees[0].numero}"))
        else:
            s = trouvees[0]
            try:
                referentiel.reimposer(c, s)
            except referentiel.StagiaireHorsSession:
                lignes.append(_ligne(b, motif=f"stagiaire non inscrit à la session {s.numero}"))
                continue
            ligne = _ligne(b, s)
            lignes.append(ligne)
            par_session[s.pk].append(ligne)

    # Deux anciens comptes rendus pour une meme session : aucun choix automatique.
    for groupe in par_session.values():
        if len(groupe) > 1:
            for ligne in groupe:
                ligne.update(decision=HORS, motif=f"{len(groupe)} comptes rendus pour la session {ligne['numero']}",
                             session=None, numero="")
    return lignes


def _ecrire(b, contenu, session):
    contenu["revision"] = revision_de(b.contenu) + 1
    contenu["ecrivain"] = ECRIVAIN
    b.contenu, b.session = contenu, session
    b.save(update_fields=["contenu", "session"])


def appliquer(lignes):
    """Applique un rapport d'`examiner` ; renvoie les lignes effectivement appliquees."""
    faites = []
    with transaction.atomic():
        for ligne in lignes:
            b = Brouillon.objects.select_for_update().filter(pk=ligne["brouillon"]).first()
            if b is None or not _a_examiner(b):
                continue
            contenu = dict(b.contenu)
            if ligne["decision"] == RATTACHE:
                session = referentiel._sessions().select_for_update().get(pk=ligne["session"])
                # Pourvue, ou l'auteur n'y anime plus, entre l'examen et l'application : on n'ecrit rien.
                if (Brouillon.objects.filter(session=session).exists()
                        or b.owner not in referentiel.formateurs_ids(session)):
                    continue
                contenu["sessionId"] = str(session.pk)
                contenu["numeroSession"] = session.numero
            else:
                session = None
                contenu["horsReferentiel"] = True
                contenu["horsReferentielMotif"] = ligne["motif"]
            _ecrire(b, contenu, session)
            faites.append(ligne)
    return faites


def annuler(lignes):
    """Defait les lignes d'un rapport applique ; renvoie le nombre de brouillons rendus a leur etat."""
    n = 0
    with transaction.atomic():
        for ligne in lignes:
            b = Brouillon.objects.select_for_update().filter(pk=ligne["brouillon"]).first()
            if b is None:
                continue
            contenu = dict(b.contenu)
            if ligne["decision"] == RATTACHE and b.session_id == ligne["session"]:
                if ligne.get("ancienSessionId") is None:
                    contenu.pop("sessionId", None)
                else:
                    contenu["sessionId"] = ligne["ancienSessionId"]
                if ligne.get("ancienNumeroSession") is None:
                    contenu.pop("numeroSession", None)
                else:
                    contenu["numeroSession"] = ligne["ancienNumeroSession"]
            elif ligne["decision"] == HORS and contenu.get("horsReferentiel"):
                contenu.pop("horsReferentiel", None)
                contenu.pop("horsReferentielMotif", None)
            else:
                continue
            # L'ecrivain d'avant ne revient que si personne n'a ecrit depuis la
            # reprise : sinon l'ancien onglet ecraserait sans controle de conflit.
            intact = b.contenu.get("ecrivain") == ECRIVAIN
            _ecrire(b, contenu, None)
            if intact:
                if ligne.get("ancienEcrivain") is None:
                    b.contenu.pop("ecrivain", None)
                else:
                    b.contenu["ecrivain"] = ligne["ancienEcrivain"]
                b.save(update_fields=["contenu"])
            n += 1
    return n
