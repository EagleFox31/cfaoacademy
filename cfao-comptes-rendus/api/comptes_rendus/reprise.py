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

from django.db import IntegrityError, transaction

from . import historique, import_referentiel, referentiel
from .models import Brouillon
from .stockage import revision_de

RATTACHE, HORS = "rattache", "hors_referentiel"
ECRIVAIN = "reprise-referentiel"



DRAPEAUX_HORS_SESSION = ("manuel", "horsCatalogue", "horsReferentiel", "horsReferentielMotif")


def sans_drapeaux_hors_session(contenu):
    """Un compte rendu lie a une session ne garde aucune marque de saisie libre."""
    return {k: v for k, v in contenu.items() if k not in DRAPEAUX_HORS_SESSION}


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


def non_lie(b):
    """Brouillon hors session : ni rattache, ni porteur d'une session du referentiel."""
    c = b.contenu if isinstance(b.contenu, dict) else {}
    return not b.session_id and referentiel.session_liee(c) is None


def examiner(tous=False):
    """Le rapport, sans rien ecrire : une ligne par ancien brouillon.

    `tous` : chaque brouillon hors session, hors catalogue et deja examines
    compris (liste de l'administrateur, qui rattache a la main)."""
    sessions = defaultdict(list)
    for s in referentiel._sessions().filter(formation__isnull=False):
        sessions[(_code(s.formation.code), s.debut.isoformat(), s.fin.isoformat())].append(s)
    pourvues = set(Brouillon.objects.filter(session__isnull=False).values_list("session_id", flat=True))

    lignes, par_session = [], defaultdict(list)
    for b in Brouillon.objects.filter(session__isnull=True).order_by("modifie_le", "pk"):
        # Un contenu illisible (pas un objet) n'a ni code ni dates : on l'ignore.
        if not isinstance(b.contenu, dict) or not (non_lie(b) if tous else _a_examiner(b)):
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
                contenu = sans_drapeaux_hors_session(contenu)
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


class Refus(Exception):
    """Rattachement a la main impossible ; le message dit pourquoi."""


def _session_cible(session_pk, numero):
    """La session visee, par son id (proposition) ou par son numero (saisi) ; verrouillee."""
    sessions = referentiel._sessions().select_for_update()
    ident = str(session_pk or "")
    if ident:
        return sessions.filter(pk=int(ident)).first() if ident.isascii() and ident.isdigit() else None
    numero = str(numero or "").strip()
    trouvees = list(sessions.filter(numero__iexact=numero)[:2]) if numero else []
    if len(trouvees) > 1:
        raise Refus(f"plusieurs sessions portent le numéro {numero} : rattachez depuis la proposition")
    return trouvees[0] if trouvees else None


def rattacher_a_la_main(pk, session_pk, user, numero=None):
    """L'administrateur rattache un brouillon hors session a une session du referentiel.

    Memes garde-fous que la reprise : session libre, auteur qui l'anime,
    stagiaires inscrits. Le contenu est reimpose d'apres le referentiel et le
    rattachement laisse une ligne dans l'historique du compte rendu."""
    with transaction.atomic():
        b = Brouillon.objects.select_for_update().filter(pk=pk).first()
        if b is None:
            raise Refus("compte rendu introuvable")
        if not non_lie(b):
            raise Refus("ce compte rendu est déjà rattaché à une session")
        session = _session_cible(session_pk, numero)
        if session is None:
            raise Refus("session introuvable")
        if Brouillon.objects.filter(session=session).exists():
            raise Refus(f"la session {session.numero} a déjà son compte rendu")
        if b.owner not in referentiel.formateurs_ids(session):
            raise Refus(f"l'auteur n'anime pas la session {session.numero}")
        avant = dict(b.contenu)
        contenu = sans_drapeaux_hors_session(avant)
        contenu["sessionId"] = str(session.pk)
        contenu["numeroSession"] = session.numero
        try:
            contenu = referentiel.reimposer(contenu, session)
        except referentiel.StagiaireHorsSession as e:
            raise Refus(f"{e} : inscrivez d'abord les stagiaires du compte rendu "
                        f"à la session {session.numero}, puis rattachez-le") from e
        # Une session pourvue entre le controle et l'ecriture : la contrainte
        # d'unicite refuse, l'administrateur recoit le meme message qu'avant.
        try:
            with transaction.atomic():
                _ecrire(b, contenu, session)
        except IntegrityError as e:
            raise Refus(f"la session {session.numero} a déjà son compte rendu") from e
        historique.noter(b, user, avant)
    return b
