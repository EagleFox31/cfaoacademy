"""L'interface HTTP du service des comptes rendus formateur.

Memes routes, memes corps JSON et memes codes que le service precedent
(Flask), pour que le portail n'ait rien a changer :

    GET  /apercu/sante                     le service repond-il, LibreOffice est-il la
    POST /apercu/page                      l'image d'une diapositive
    POST /apercu/photo                     une photo, reduite ; renvoie son identifiant
    POST /apercu/document                  le rapport complet (pptx ou pdf)
    POST /apercu/rapport                   le rapport complet, page par page
    POST /apercu/rapports                  le meme, produit en tache de fond
    GET  /apercu/rapports/<id>[/fichier]   son etat, puis le fichier
    POST /apercu/redaction                 une proposition de texte
    /cr-donnees/connexion|session|deconnexion
    /cr-donnees/brouillons[/<id>]          les comptes rendus en cours
    /cr-donnees/brouillons/<id>/verrou     le verrou d'un compte rendu partage
    GET  /cr-donnees/brouillons/<id>/historique  qui a change quoi, et quand
    GET  /cr-donnees/photos/<id>.jpg       une photo envoyee

Chaque route qui touche une donnee appelle le PEP Cerbos
(`enforce_permission`) : aucun role n'est teste dans ce fichier.
"""
import base64
import binascii
import logging
import re
from pathlib import Path

from django.conf import settings
from django.db import IntegrityError
from django.http import FileResponse
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .limites import Apercu, ConnexionParIP, Photo as LimitePhoto, Rendu

import photos
from core.auth import comptes, locale
from core.auth.identity import identifiant_par_id, profils_locaux, profil_local
from core.authz.cerbos import enforce_permission
from moteur import rediger
from moteur_certification import rediger_appreciation_certification, rediger_bilan_certification
from moteur_fiche import rediger_appreciation
from moteur_session import rediger_acquisition, rediger_bilan, rediger_progression
from service import CACHE, MODELE, SOFFICE, document, fiches_en_lot, image_de, rapport, rapport_et_classeur

from . import erreurs, historique, referentiel, reprise, stockage, taches, verrou
from .models import Brouillon, Erreur, Photo, TacheRapport
from .perimetre import perimetre_du_contenu

journal = logging.getLogger(__name__)

COMPTE_RENDU = "compte_rendu"
PHOTO = "compte_rendu_photo"
RENDU = "compte_rendu_rendu"
JOURNAL = "compte_rendu_journal"


HORS_SESSION = ("compte rendu hors session : consultation seule ; "
                "l'administrateur le rattache à une session de formation")


def _erreur(message, code):
    return Response({"erreur": message}, status=code)


def _echec_du_rendu(request, action, contexte=None):
    """La cause reste dans les journaux (serveur et `erreurs`) : le
    navigateur ne recoit ni chemin ni message interne."""
    journal.exception("rendu en echec")
    erreurs.noter("service", action, "rendu en echec", user=request.user, contexte=contexte)
    return _erreur("rendu impossible", 500)


def _autoriser(request, kind, ident, action, owner=None, scope_node="", brand="", formateurs=None):
    """PEP : la decision revient au PDP Cerbos (default-deny)."""
    attr = {"ownerId": owner if owner is not None else request.user.id,
            "scopeNode": scope_node, "brand": brand}
    if formateurs:  # absent ou vide : la regle du proprietaire s'applique
        attr["formateurs"] = list(formateurs)
    enforce_permission(request.user.to_cerbos(), {"kind": kind, "id": ident, "attr": attr}, action)


def _formateurs(b):
    """Les formateurs d'un compte rendu partage ; [] pour un brouillon a un seul auteur."""
    return referentiel.formateurs_ids(b.session) if b is not None and b.session_id else []


def _autoriser_brouillon(request, b, action):
    _autoriser(request, COMPTE_RENDU, b.ident, action, b.owner, b.scope_node, b.brand,
               formateurs=_formateurs(b))


def _voit_tout(request):
    """Equipe technique : lit les comptes rendus et photos de tous les
    formateurs, pour reproduire leurs apercus et rapports. Ce qu'elle
    enregistre reste sous son propre id : les originaux ne changent jamais."""
    return "superadmin" in (request.user.roles or [])


def _administre(request):
    return bool({"admin_referentiel", "superadmin"} & set(request.user.roles or []))


def _lit_tout(request):
    """Equipe technique et lecteurs des comptes rendus : lisent ceux de tous
    les formateurs (liste, contenu, photos). Le lecteur n'ecrit jamais :
    Cerbos lui refuse create, update et delete, et `_d_un_autre` ferme
    l'ecriture a qui est aussi formateur."""
    return _voit_tout(request) or "lecteur_cr" in (request.user.roles or [])


def _d_un_autre(request, ident):
    """Un compte rendu qui n'est ni a lui ni partage avec lui : celui qui le
    lit par son droit de lecteur ne l'ecrit ni ne le supprime, meme s'il
    anime lui-meme des sessions. L'equipe technique garde sa copie a part."""
    return not _voit_tout(request) and Brouillon.objects.filter(ident=ident).exclude(owner=request.user.id).exists()


def _corps(request):
    return request.data if isinstance(request.data, dict) else {}


def _ids_cites(x):
    ids, pile = set(), [x]
    while pile:
        x = pile.pop()
        if isinstance(x, dict):
            if "id" in x:
                ids.add(str(x["id"]))
            pile.extend(x.values())
        elif isinstance(x, list):
            pile.extend(x)
    return ids


def _photos_a_soi(request, valeurs):
    """Les `valeurs` des pages, sans les photos d'un autre formateur.

    Un rendu lit les photos par leur identifiant : sans ce tri, un
    identifiant connu suffirait a voir la photo d'un autre dans un apercu.
    Une photo retiree perd son `id` et le rendu l'ignore, comme une photo
    absente.
    """
    valeurs = [v if isinstance(v, dict) else {} for v in valeurs]
    cites = set().union(*(_ids_cites(v.get("@photos")) for v in valeurs))
    lisibles = Photo.objects.all() if _lit_tout(request) else Photo.objects.filter(owner=request.user.id)
    a_soi = set(lisibles.filter(ident__in=cites)
                .values_list("ident", flat=True)) if cites else set()

    def trier(x):
        if isinstance(x, dict):
            x = {k: trier(v) for k, v in x.items()}
            if "id" in x and str(x["id"]) not in a_soi:
                x["id"] = None
            return x
        if isinstance(x, list):
            return [trier(v) for v in x]
        return x

    return [{**v, "@photos": trier(v["@photos"])} if "@photos" in v else v for v in valeurs]


class Sante(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        # Route publique : l'etat seul, ni modele ni chemins (revue securite, m5).
        return Response({"pret": Path(MODELE).exists() and Path(SOFFICE).exists()})


# ── Connexion ──────────────────────────────────────────────────────────
# Mode integre : l'identite vient de Keycloak (oauth2-proxy), le portail
# est renvoye vers la connexion de la plateforme. Mode local : le profil
# de l'identifiant, apres verification du mot de passe. Mode autonome :
# un profil fictif choisi par son identifiant, sans mot de passe.

class Connexion(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ConnexionParIP]

    def post(self, request):
        if settings.DEPLOYMENT_MODE == "integrated":
            return Response({"erreur": "connexion par la plateforme",
                             "redirection": settings.OIDC_CONNEXION}, status=401)
        corps = _corps(request)
        identifiant = str(corps.get("identifiant") or "")
        if settings.DEPLOYMENT_MODE == "local":
            try:
                if not comptes.verifier(identifiant, str(corps.get("motDePasse") or "")):
                    return _erreur("identifiant ou mot de passe incorrect", 401)
            except comptes.TropDEssais:
                return _erreur("trop de tentatives, réessayez dans une minute", 429)
        profil = profil_local(identifiant)
        if not profil:
            return _erreur("identifiant ou mot de passe incorrect", 401)
        persistante = bool(corps.get("seSouvenir"))
        marque = comptes.marque(profil.get("identifiant")) if settings.DEPLOYMENT_MODE == "local" else ""
        valeur, duree = locale.signer_session(profil["id"], persistante, marque)
        r = Response({k: v for k, v in profil.items() if k != "identifiant"} | {"compte": True})
        r.set_cookie(locale.COOKIE, valeur, max_age=duree if persistante else None,
                     httponly=True, samesite="Lax", path="/",
                     secure=settings.COOKIE_SECURE)
        return r


class Session(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        if not request.user:
            return _erreur("aucune session", 401)
        return Response(request.user.profil_portail())


class Deconnexion(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        corps = {"deconnecte": True}
        if settings.DEPLOYMENT_MODE == "integrated":
            corps["redirection"] = settings.OIDC_DECONNEXION
        # Mode local : le cookie signe ne suffit plus apres la deconnexion,
        # meme recopie ailleurs ; seule la session de cet appareil est fermee
        # (un cookie ancien, sans sid, ferme toutes celles du compte).
        lu = locale.lire_session(request.COOKIES.get(locale.COOKIE))
        if settings.DEPLOYMENT_MODE == "local" and lu:
            identifiant = identifiant_par_id(lu[0])
            if identifiant and lu[1] == comptes.marque(identifiant):
                if lu[2]:
                    comptes.fermer_session(lu[2], locale.DUREE_PERSISTANTE)
                else:
                    comptes.fermer_sessions(identifiant)
        r = Response(corps)
        r.delete_cookie(locale.COOKIE, path="/", samesite="Lax")
        return r


# ── Comptes rendus en cours ────────────────────────────────────────────
# Ranges sous l'id du principal : chacun ne voit que les siens (l'equipe
# technique lit aussi ceux des autres, voir `_voit_tout`). Le compte rendu
# d'une session du référentiel est partage : un seul par session, range
# sous son createur, lu et ecrit a egalite par les formateurs de la session.

def _partages(request):
    """Les comptes rendus partages des sessions que le principal anime, crees par un autre."""
    return (Brouillon.objects.filter(session__animations__formateur_id=request.user.id)
            .exclude(owner=request.user.id).distinct()
            .select_related("session").prefetch_related("session__animations"))


def _ordre_de_lecture(request):
    """Entre plusieurs comptes rendus du meme id, celui qu'un lecteur voit :
    l'original (le premier cree) ; une copie de l'equipe technique, plus
    recente, ne le masque que pour l'equipe technique."""
    return "-modifie_le" if _voit_tout(request) else "pk"

def _nom_de_profil(p):
    return f"{(p or {}).get('firstName') or ''} {(p or {}).get('lastName') or ''}".strip()


def _noms_formateurs(b, profils, originaux=None, sans_contenu=False):
    """Les formateurs d'un compte rendu, pour le filtre des listes : ceux
    de sa session, a defaut son auteur, a defaut le formateur saisi.
    Une seule forme par personne : le nom de son profil des qu'il est
    connu, celui du planning sinon (sans quoi le filtre la montrerait deux
    fois). `profils` : les profils locaux par id, lus une fois par requete ;
    `originaux` : pour la copie de l'equipe technique, qui ne se rattache
    pas, la session de l'original du meme id. `sans_contenu` : jamais le
    formateur saisi (vue d'administration, qui ne lit pas le contenu)."""
    session = b.session if b.session_id else (originaux or {}).get(b.ident)
    if session is not None:
        noms = [_nom_de_profil(profils.get(a.formateur_id)) or a.nom_fichier
                for a in session.animations.all() if a.formateur_id or a.nom_fichier]
        noms = list(dict.fromkeys(n for n in noms if n))
        if noms:
            return noms
    nom = _nom_de_profil(profils.get(b.owner))
    if not nom and not sans_contenu and isinstance(b.contenu, dict):
        nom = str(b.contenu.get("formateur") or "").strip()
    return [nom] if nom else []


class BrouillonsListe(APIView):
    def get(self, request):
        _autoriser(request, COMPTE_RENDU, "*", "list")
        brouillons, supprimes, revisions = stockage.lister(request.user.id)
        avec_session = Brouillon.objects.select_related("session").prefetch_related("session__animations")
        siens = list(avec_session.filter(owner=request.user.id))
        profils = {p.get("id"): p for p in profils_locaux() if isinstance(p, dict)}
        originaux = {}
        if _voit_tout(request):
            sans_session = [b.ident for b in siens if not b.session_id]
            originaux = {o.ident: o.session for o in avec_session.filter(
                ident__in=sans_session, session__isnull=False).exclude(owner=request.user.id)}
        formateurs = {b.ident: _noms_formateurs(b, profils, originaux) for b in siens}
        vus = {b.ident for b in siens}
        consultation = []
        for b in _partages(request).order_by("-modifie_le"):
            if b.ident not in vus:
                vus.add(b.ident)
                brouillons.append(b.contenu)
                formateurs[b.ident] = _noms_formateurs(b, profils)
        if _lit_tout(request):
            # Ceux des formateurs ensuite ; pour l'equipe technique, sa copie
            # masque l'original du meme id, le lecteur lit l'original.
            for b in avec_session.exclude(owner=request.user.id).order_by(_ordre_de_lecture(request)):
                if b.ident not in vus:
                    vus.add(b.ident)
                    brouillons.append(b.contenu)
                    formateurs[b.ident] = _noms_formateurs(b, profils)
                    if not _voit_tout(request):
                        consultation.append(b.ident)
        # `consultation` : ceux que le principal lit sans pouvoir les modifier.
        return Response({"brouillons": brouillons, "supprimes": supprimes,
                         "revisionsSupprimees": revisions, "formateurs": formateurs,
                         "consultation": consultation})


def _verrouille(request, b):
    """Un collegue modifie ce compte rendu (ou le verrou a ete perdu) : 423, avec l'etat du verrou."""
    return Response({"ecrit": False, "verrouille": True, "verrou": verrou.etat(b, request.user.id)},
                    status=status.HTTP_423_LOCKED)


class BrouillonDetail(APIView):
    def _existant(self, request, ident):
        """Le sien, sinon le compte rendu partage d'une session qu'il anime."""
        return (Brouillon.objects.filter(owner=request.user.id, ident=ident).first()
                or _partages(request).filter(ident=ident).first())

    def _adoption(self, request, autre):
        """Un compte rendu existe deja pour cette session : le navigateur l'adopte,
        sa propre copie reste sur le poste."""
        _autoriser_brouillon(request, autre, "read")
        return Response({"ecrit": False, "conflit": True, "adoption": True,
                         "brouillon": autre.contenu}, status=409)

    def get(self, request, ident):
        if not stockage.valide(ident):
            return _erreur("requête invalide", 400)
        b = self._existant(request, ident)
        if not b and _lit_tout(request):
            b = Brouillon.objects.filter(ident=ident).order_by(_ordre_de_lecture(request)).first()
        if not b:
            return _erreur("introuvable", 404)
        _autoriser_brouillon(request, b, "read")
        contenu = b.contenu
        # Lie avant D11 : le numero de session est fourni a la lecture, sans reecrire.
        if b.session_id and isinstance(contenu, dict) and not contenu.get("numeroSession"):
            contenu = {**contenu, "numeroSession": b.session.numero}
        return Response(contenu)

    def put(self, request, ident):
        if not stockage.valide(ident) or not isinstance(request.data, dict):
            return _erreur("requête invalide", 400)
        b = self._existant(request, ident)
        if b:
            _autoriser_brouillon(request, b, "update")
        elif _d_un_autre(request, ident):
            raise PermissionDenied("Ce compte rendu est en consultation : il n'est pas modifiable.")
        # Un compte rendu stocke hors session ne se rattache que par
        # l'administrateur (action `rattacher`) : un envoi qui porte une
        # session ne doit pas le lier ni en ecraser le contenu.
        if b and reprise.non_lie(b) and not _voit_tout(request):
            return _erreur(HORS_SESSION, 400)
        contenu = request.data
        lie = referentiel.session_liee(contenu)
        if b and b.session_id and not lie \
                and stockage.revision_de(contenu) < stockage.revision_de(b.contenu):
            # Copie d'un poste anterieure au rattachement (reprise) : elle
            # cede la place a la version rattachee, comme tout conflit.
            return Response({"ecrit": False, "conflit": True, "brouillon": b.contenu}, status=409)
        if lie:
            # Brouillon d'une session du référentiel : il faut pouvoir la lire,
            # et le serveur reimpose ce qui vient du referentiel.
            if not referentiel.peut_lire(request, lie):
                raise PermissionDenied("Action 'read' non autorisée sur cette ressource.")
            try:
                contenu = referentiel.reimposer(reprise.sans_drapeaux_hors_session(contenu), lie)
            except referentiel.StagiaireHorsSession as e:
                return _erreur(str(e), 400)
        # Les droits se jugent sur le perimetre du contenu tel que stocke,
        # pas sur la marque brute envoyee par le client.
        perimetre = perimetre_du_contenu(contenu)
        if not b or perimetre != (b.scope_node, b.brand):
            _autoriser(request, COMPTE_RENDU, ident, "create", None, *perimetre)
        # Un compte rendu part toujours d'une session (11/12) : sans session,
        # ni creation ni modification. Un ancien compte rendu hors session se
        # consulte ; l'administrateur le rattache. L'equipe technique ecrit ses
        # copies sous son id, comme avant.
        if not lie and not _voit_tout(request):
            return _erreur(HORS_SESSION, 400)
        if b and b.session_id and (not lie or lie.pk != b.session_id):
            return _erreur("un compte rendu partagé reste sur sa session", 400)
        if b and b.session_id and not verrou.detenu_par(b, request.user.id):
            return _verrouille(request, b)
        # Compte rendu partage : un seul par session. La copie de l'equipe
        # technique, sous son id, ne s'y rattache pas.
        session = lie if lie and not _voit_tout(request) else None
        if session and not (b and b.session_id):
            # Rattacher un compte rendu a une session : ses animateurs seuls.
            # Lire la session (lecteur, administrateur) ne suffit pas.
            if not referentiel.peut_rediger(request, session):
                raise PermissionDenied("Seuls les formateurs de la session redigent son compte rendu.")
        if session:
            autre = Brouillon.objects.filter(session=session).exclude(pk=b.pk if b else None).first()
            if autre:
                return self._adoption(request, autre)
        avant = dict(b.contenu) if b else {}
        # L'onglet (`ecrivain`) vient du poste ; le compte, du serveur : un
        # autre compte ne peut pas se faire passer pour cet onglet.
        contenu["ecrivainCompte"] = str(request.user.id)
        try:
            garde, ecrit = stockage.ecrire(b.owner if b else request.user.id, ident, contenu, session=session)
        except IntegrityError:
            # Un collegue l'a cree au meme instant.
            autre = Brouillon.objects.filter(session=session).first() if session else None
            if not autre:
                raise
            return self._adoption(request, autre)
        if ecrit == stockage.CONFLIT:
            # Copie perimee : la version gardee part avec le refus, pour
            # que l'onglet propose de la reprendre.
            return Response({"ecrit": False, "conflit": True, "brouillon": garde}, status=409)
        if ecrit and session:
            # Enregistrer vaut saisie ; le createur detient d'emblee le verrou.
            if b:
                verrou.signe_de_vie(b, request.user.id, saisie=True)
            else:
                verrou.prendre(Brouillon.objects.get(session=session), request.user)
            historique.noter(Brouillon.objects.get(session=session), request.user, avant)
        return Response({"ecrit": ecrit, "brouillon": garde})

    def delete(self, request, ident):
        if not stockage.valide(ident):
            return _erreur("requête invalide", 400)
        b = self._existant(request, ident)
        if b:
            _autoriser_brouillon(request, b, "delete")
        elif _d_un_autre(request, ident):
            raise PermissionDenied("Ce compte rendu est en consultation : il n'est pas supprimable.")
        else:
            _autoriser(request, COMPTE_RENDU, ident, "delete")
        if b and reprise.non_lie(b) and not _voit_tout(request):
            # Hors session : garde pour le rattachement par l'administrateur.
            return _erreur(HORS_SESSION, 400)
        if b and b.session_id and not verrou.libre_ou_a(b, request.user.id):
            return _verrouille(request, b)
        # Partage : supprime pour tous les formateurs de la session, pour
        # qu'aucune de leurs copies ne le fasse revenir.
        stockage.supprimer(b.owner if b else request.user.id, ident,
                           aussi={request.user.id, *_formateurs(b)})
        return Response({"supprime": True})


class VerrouDetail(APIView):
    """Le verrou du compte rendu partage d'une session.

    GET    son etat ;  POST le prendre (ou le reprendre) ;
    PATCH  signe de vie du detenteur, `{"saisie": true}` s'il a tape depuis le precedent ;
    DELETE le rendre, ou, pour l'administrateur, liberer celui d'un autre (trace).
    Pris par un autre, ou perdu : 423 avec l'etat.
    """

    def _partage(self, request, ident):
        if not stockage.valide(ident):
            return None
        b = BrouillonDetail()._existant(request, ident)
        if b is None or not b.session_id:
            b = Brouillon.objects.filter(ident=ident, session__isnull=False).first()
        return b

    def get(self, request, ident):
        b = self._partage(request, ident)
        if not b:
            return _erreur("introuvable", 404)
        _autoriser_brouillon(request, b, "read")
        return Response(verrou.etat(b, request.user.id))

    def post(self, request, ident):
        b = self._partage(request, ident)
        if not b:
            return _erreur("introuvable", 404)
        _autoriser_brouillon(request, b, "update")
        if not verrou.prendre(b, request.user):
            return _verrouille(request, b)
        return Response(verrou.etat(b, request.user.id))

    def patch(self, request, ident):
        b = self._partage(request, ident)
        if not b:
            return _erreur("introuvable", 404)
        _autoriser_brouillon(request, b, "update")
        if not verrou.signe_de_vie(b, request.user.id, saisie=bool(_corps(request).get("saisie"))):
            return _verrouille(request, b)
        return Response(verrou.etat(b, request.user.id))

    def delete(self, request, ident):
        b = self._partage(request, ident)
        if not b:
            return _erreur("introuvable", 404)
        if verrou.detenu_par(b, request.user.id):
            _autoriser_brouillon(request, b, "update")
            verrou.liberer(b, request.user.id)
        elif verrou.libre_ou_a(b, request.user.id):
            # deja libre (rendu entre-temps) : rien a faire, pour qui peut le lire ou le liberer
            if not _administre(request):
                _autoriser_brouillon(request, b, "read")
            else:
                _autoriser_brouillon(request, b, "deverrouiller")
        else:
            _autoriser_brouillon(request, b, "deverrouiller")
            verrou.liberer_a_la_main(b, request.user)
        return Response(verrou.etat(b, request.user.id))


class HistoriqueDetail(APIView):
    """L'historique d'un compte rendu partage, en lecture seule, pour qui peut le lire."""

    def get(self, request, ident):
        b = VerrouDetail()._partage(request, ident)
        if not b:
            return _erreur("introuvable", 404)
        _autoriser_brouillon(request, b, "read")
        return Response({"historique": historique.lire(b)})


# ── Administration : comptes rendus partages (D3, choix A) ─────────────
# L'administrateur du referentiel voit qui ecrit quoi et quand, et libere un
# verrou ; il ne lit jamais le contenu (action Cerbos `superviser`, pas `read`).

def _libelle_session(session):
    return (session.formation.libelle if session.formation_id else "") or session.libelle_fichier


class ComptesRendusAdmin(APIView):
    def get(self, request):
        """Les comptes rendus partages : session, formateurs, derniere modification, verrou ; sans contenu."""
        _autoriser(request, COMPTE_RENDU, "*", "superviser")
        profils = {p.get("id"): p for p in profils_locaux() if isinstance(p, dict)}
        lignes = []
        for b in (Brouillon.objects.filter(session__isnull=False)
                  .select_related("session__formation").prefetch_related("session__animations")):
            s = b.session
            lignes.append({
                "ident": b.ident,
                "session": {"numero": s.numero, "libelle": _libelle_session(s),
                            "debut": s.debut.isoformat(), "fin": s.fin.isoformat()},
                "auteur": _nom_de_profil(profils.get(b.owner)) or "Auteur inconnu",
                "formateurs": _noms_formateurs(b, profils, sans_contenu=True),
                "modifieLe": b.modifie_le,
                "verrou": verrou.etat(b, request.user.id),
            })
        # Les verrouilles d'abord, puis les plus recemment modifies.
        lignes.sort(key=lambda x: x["modifieLe"] or "", reverse=True)
        lignes.sort(key=lambda x: x["verrou"]["libre"])
        return Response({"comptesRendus": lignes})


class NonRattachesAdmin(APIView):
    """Les comptes rendus hors session, pour les rattacher a la main : code,
    intitule, dates, auteur et session proposee (meme code, memes dates) ; sans contenu."""

    def get(self, request):
        _autoriser(request, COMPTE_RENDU, "*", "rattacher")
        profils = {p.get("id"): p for p in profils_locaux() if isinstance(p, dict)}
        # Les copies de l'equipe technique (superadmin) ne sont pas a rattacher.
        techniques = {i for i, p in profils.items() if "superadmin" in (p.get("roles") or [])}
        modifies = dict(Brouillon.objects.filter(session__isnull=True).values_list("pk", "modifie_le"))
        lignes = [{
            "brouillon": x["brouillon"], "ident": x["ident"],
            "auteur": _nom_de_profil(profils.get(x["owner"])) or "Auteur inconnu",
            "code": x["code"], "intitule": x["intitule"], "debut": x["debut"], "fin": x["fin"],
            "modifieLe": modifies.get(x["brouillon"]),
            "proposition": {"session": x["session"], "numero": x["numero"]} if x["session"] else None,
            "motif": x["motif"],
        } for x in reprise.examiner(tous=True) if x["owner"] not in techniques]
        lignes.sort(key=lambda x: x["modifieLe"] or "", reverse=True)
        return Response({"comptesRendus": lignes})


class RattacherAdmin(APIView):
    """Rattache un compte rendu hors session a une session du referentiel ; trace dans son historique."""

    def post(self, request, pk):
        _autoriser(request, COMPTE_RENDU, "*", "rattacher")
        corps = request.data if isinstance(request.data, dict) else {}
        try:
            b = reprise.rattacher_a_la_main(pk, corps.get("session"), request.user, numero=corps.get("numero"))
        except reprise.Refus as e:
            return _erreur(str(e), 400)
        return Response({"rattache": True, "ident": b.ident, "session": b.session.numero})


def _categorie_rubrique(chemin):
    """La rubrique, sans ce qui identifie une personne ou une photo :
    `textes.fiche-<stagiaire>.appreciation` -> `textes.fiche-stagiaire`,
    `legendes.<photo>` -> `legendes` ; `jours.<n>` garde son numero."""
    seg = str(chemin or "").split(".")
    if seg[0] == "textes" and len(seg) > 1:
        return "textes.fiche-stagiaire" if seg[1].startswith("fiche-") else f"textes.{seg[1]}"
    if seg[0] == "jours" and len(seg) > 1 and seg[1].isdigit():
        return f"jours.{seg[1]}"
    return seg[0]


class HistoriqueAdmin(APIView):
    """L'historique d'un compte rendu partage, resume : qui, quand, quelles rubriques ; ni avant ni apres."""

    def get(self, request, ident):
        # Le droit d'abord : sans lui, pas de difference entre « existe » et « n'existe pas ».
        _autoriser(request, COMPTE_RENDU, "*", "superviser")
        b = Brouillon.objects.filter(ident=ident, session__isnull=False).first() if stockage.valide(ident) else None
        if not b:
            return _erreur("introuvable", 404)
        _autoriser_brouillon(request, b, "superviser")
        return Response({"historique": [
            {"revision": h["revision"], "auteurNom": h["auteurNom"], "le": h["le"],
             "rubriques": list(dict.fromkeys(_categorie_rubrique(r) for r in h["rubriques"]))}
            for h in historique.lire(b)]})


# ── Photos ─────────────────────────────────────────────────────────────

class PhotoEnvoi(APIView):
    throttle_classes = [LimitePhoto]

    def post(self, request):
        """Recoit une photo, la reduit et renvoie son identifiant.

        Le corps de la requete est l'image elle-meme : l'apercu n'echange
        ensuite plus que l'identifiant.
        """
        donnees = request.body
        if not donnees:
            return _erreur("image attendue", 400)
        _autoriser(request, PHOTO, "_new", "create")
        try:
            sortie = photos.enregistrer(donnees, CACHE)
        except photos.Occupe:
            return _erreur("service occupé, réessayez", 503)
        except Exception:  # noqa: BLE001 — fichier illisible
            journal.info("photo refusee", exc_info=True)
            return _erreur("image illisible", 400)
        photo, creee = Photo.objects.get_or_create(owner=request.user.id, ident=sortie["id"])
        if not creee:
            # Renvoyee : le delai de grace du menage repart d'aujourd'hui (revue P2-3).
            Photo.objects.filter(pk=photo.pk).update(cree_le=timezone.now())
        if not photos._chemin(sortie["id"]):
            # Un justificatif de meme empreinte a pu etre efface entre l'ecriture et la ligne `Photo`.
            photos.enregistrer(donnees, CACHE)
        return Response(sortie)


class PhotoServie(APIView):
    def get(self, request, ident):
        lisibles = Photo.objects.all() if _lit_tout(request) else Photo.objects.filter(owner=request.user.id)
        p = lisibles.filter(ident=ident).first()
        if not p:
            return _erreur("introuvable", 404)
        _autoriser(request, PHOTO, ident, "read", p.owner, p.scope_node, p.brand)
        chemin = photos._chemin(ident, CACHE)
        if not chemin:
            return _erreur("introuvable", 404)
        r = FileResponse(open(chemin, "rb"), content_type="image/jpeg")
        # Pas de cache d'un an : une photo un temps servie vide restait vide
        # dans le navigateur apres sa reparation.
        r["Cache-Control"] = "private, no-cache"
        return r


# ── Rendu ──────────────────────────────────────────────────────────────

class Page(APIView):
    throttle_classes = [Apercu]

    def post(self, request):
        """L'image d'une diapositive, pour le mode apercu.

        `voisines` : les pages qui partagent ses tailles de texte (les autres
        journees pour un jour), `[{diapo, valeurs}]`.
        """
        _autoriser(request, RENDU, "service", "render")
        corps = _corps(request)
        diapo = corps.get("diapo")
        if not isinstance(diapo, int):
            return _erreur("diapo attendue (entier)", 400)
        voisines = [v for v in corps.get("voisines") or []
                    if isinstance(v, dict) and isinstance(v.get("diapo"), int)]
        valeurs, *autres = _photos_a_soi(request, [corps.get("valeurs")]
                                         + [v.get("valeurs") for v in voisines])
        voisines = [{**v, "valeurs": a} for v, a in zip(voisines, autres)]
        try:
            chemin = image_de(diapo, valeurs, voisines)
        except Exception:  # noqa: BLE001
            return _echec_du_rendu(request, "apercu d'une page", {"diapo": diapo})
        return FileResponse(open(chemin, "rb"), content_type="image/png")


def _fichier(chemin, nom):
    return FileResponse(open(chemin, "rb"), as_attachment=True, filename=nom)


class Document(APIView):
    throttle_classes = [Rendu]

    def post(self, request):
        """Le rapport complet, une fois la relecture terminee."""
        _autoriser(request, RENDU, "service", "render")
        corps = _corps(request)
        parties = corps.get("parties") or []
        if not parties:
            return _erreur("aucune partie retenue", 400)
        nb_jours = _borne(corps.get("nbJours"), JOURS_MAX)
        nb_participants = _borne(corps.get("nbParticipants"), PARTICIPANTS_MAX)
        if nb_jours is None or nb_participants is None:
            return _erreur(f"{JOURS_MAX} jours et {PARTICIPANTS_MAX} participants au plus", 400)
        try:
            chemin = document(
                parties, _photos_a_soi(request, [corps.get("valeurs")])[0],
                nb_jours, nb_participants,
                corps.get("format") or "pptx", corps.get("variantes"))
        except Exception:  # noqa: BLE001
            return _echec_du_rendu(request, "document complet", {"parties": parties})
        return _fichier(chemin, f"rapport{Path(chemin).suffix}")


LOTS_MAX = 60
# Bornes d'une demande de rendu : chaque page coute un passage de LibreOffice.
JOURS_MAX = 60
PARTICIPANTS_MAX = 60
PAGES_MAX = 400
TROP_DE_PAGES = f"{PAGES_MAX} pages au plus par envoi"
CLASSEUR_MAX = 5 * 1024 * 1024
CLASSEUR_MAX_BASE64 = 4 * -(-CLASSEUR_MAX // 3)
CLASSEUR_TROP_LOURD = "fiche Excel trop lourde : 5 Mo au plus"


def _borne(valeur, maxi):
    """Un entier de 0 a `maxi` (absent vaut 0), sinon None."""
    if isinstance(valeur, bool):
        return None
    try:
        n = int(valeur or 0)
    except (TypeError, ValueError):
        return None
    return n if 0 <= n <= maxi else None


def _nb_pages(corps):
    pages = corps.get("pages")
    return len(pages) if isinstance(pages, list) else 0


def _pages(request, corps):
    pages = [p for p in corps.get("pages") or [] if isinstance(p, dict) and p.get("diapo")]
    valeurs = _photos_a_soi(request, [p.get("valeurs") for p in pages])
    return [{**p, "valeurs": v} for p, v in zip(pages, valeurs)]


def _format(corps):
    return "pdf" if corps.get("format") == "pdf" else "pptx"


class RapportComplet(APIView):
    throttle_classes = [Rendu]

    def post(self, request):
        """Le rapport termine : chaque page avec ses propres valeurs."""
        _autoriser(request, RENDU, "service", "render")
        corps = _corps(request)
        if _nb_pages(corps) > PAGES_MAX:
            return _erreur(TROP_DE_PAGES, 400)
        pages = _pages(request, corps)
        if not pages:
            return _erreur("aucune page", 400)
        try:
            chemin = rapport(pages, _format(corps))
        except Exception:  # noqa: BLE001
            return _echec_du_rendu(request, "rapport complet",
                                   {"diapos": [p.get("diapo") for p in pages]})
        return _fichier(chemin, f"rapport{Path(chemin).suffix}")


def _lancer(request, format_, fonction, donnees):
    """Inscrit la tache et lance la production ; 429 si la file est pleine."""
    try:
        tache = taches.creer(request.user.id, format_)
    except taches.FileEncombree as e:
        return _erreur(str(e), 429)
    taches.lancer_en_fond(taches.produire, tache.id, fonction, donnees, tache.format)
    return Response({"id": tache.id}, status=status.HTTP_202_ACCEPTED)


class RapportLancer(APIView):
    throttle_classes = [Rendu]

    def post(self, request):
        """Lance la production du rapport ; renvoie l'identifiant a suivre."""
        _autoriser(request, RENDU, "service", "render")
        corps = _corps(request)
        if "lots" in corps:
            return self._fiches(request, corps)
        if _nb_pages(corps) > PAGES_MAX:
            return _erreur(TROP_DE_PAGES, 400)
        pages = _pages(request, corps)
        if not pages:
            return _erreur("aucune page", 400)
        if "classeur" in corps:
            return self._avec_classeur(request, corps, pages)
        return _lancer(request, _format(corps), rapport, pages)

    def _avec_classeur(self, request, corps, pages):
        """Le rapport et la fiche d'evaluation Excel, ensemble dans un .zip
        (decision du 11/12). Le classeur vient du navigateur, en base64."""
        brut = corps.get("classeur")
        brut = brut if isinstance(brut, dict) else {}
        chaine = brut.get("contenu") or ""
        # La taille se juge sur le texte base64, avant de rien decoder.
        if isinstance(chaine, str) and len(chaine) > CLASSEUR_MAX_BASE64:
            return _erreur(CLASSEUR_TROP_LOURD, 400)
        try:
            contenu = base64.b64decode(chaine, validate=True)
        except (TypeError, ValueError, binascii.Error):
            contenu = b""
        if len(contenu) > CLASSEUR_MAX:
            return _erreur(CLASSEUR_TROP_LOURD, 400)
        # Un .xlsx est une archive zip : on refuse tout autre contenu.
        if not contenu.startswith(b"PK\x03\x04"):
            return _erreur("fiche Excel illisible", 400)
        nom = nom_de_fichier(str(corps.get("nom") or ""))
        nom_classeur = nom_de_fichier(re.sub(r"\.xlsx$", "", str(brut.get("nom") or ""), flags=re.I))
        if nom_classeur == "rapport":
            nom_classeur = "Évaluation"

        # Le classeur (5 Mo au plus) reste en memoire le temps du rendu : la
        # tache le recoit tel quel, sans fichier temporaire a nettoyer.

        def produire(pages_, _format_):
            return rapport_et_classeur(pages_, nom, contenu, nom_classeur)

        return _lancer(request, "zip", produire, pages)

    def _fiches(self, request, corps):
        """Les fiches individuelles, une par stagiaire, dans un .zip (D9)."""
        brut = corps.get("lots")
        # Une fiche par stagiaire : au-dela d'une session pleine, la demande est refusee
        # avant tout rendu (chaque lot coute un passage de LibreOffice).
        if isinstance(brut, list) and len(brut) > LOTS_MAX:
            return _erreur(f"{LOTS_MAX} fiches au plus par envoi", 400)
        if isinstance(brut, list) and sum(_nb_pages(l) for l in brut if isinstance(l, dict)) > PAGES_MAX:
            return _erreur(TROP_DE_PAGES, 400)
        lots = [{"nom": str(l.get("nom") or ""), "pages": _pages(request, l)}
                for l in (brut if isinstance(brut, list) else []) if isinstance(l, dict)]
        lots = [l for l in lots if l["pages"]]
        if not lots:
            return _erreur("aucune fiche", 400)
        return _lancer(request, "zip", _en_lot, lots)


def _en_lot(lots, _format_):
    return fiches_en_lot(lots)


def nom_de_fichier(brut):
    """« Compte rendu formation … du 06-10.07.26 », sans caractere interdit."""
    nom = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', "-", brut or "")
    return re.sub(r"\s+", " ", nom).strip(" .")[:150].strip() or "rapport"


def _tache(request, ident):
    t = TacheRapport.objects.filter(id=ident, owner=request.user.id).first()
    if t:
        _autoriser(request, RENDU, ident, "read", t.owner)
    return t


class RapportEtat(APIView):
    def get(self, request, ident):
        t = _tache(request, ident)
        if not t:
            return _erreur("introuvable", 404)
        etat = taches.etat(t)
        return Response({"etat": etat, **({"erreur": t.erreur} if etat == "echec" else {})})


class RapportFichier(APIView):
    def get(self, request, ident):
        t = _tache(request, ident)
        if not t or taches.etat(t) != "pret" or not Path(t.chemin).exists():
            return _erreur("rapport indisponible", 404)
        # Le navigateur telecharge par un simple lien : le nom vient d'ici. Il
        # garde accents et espaces, comme les comptes rendus des formateurs ;
        # seuls les caracteres interdits dans un nom de fichier sont retires.
        nom = nom_de_fichier(request.query_params.get("nom", ""))
        return _fichier(t.chemin, f"{nom}.{t.format}")


# ── Redaction ──────────────────────────────────────────────────────────

class Redaction(APIView):
    def post(self, request):
        """Une proposition de texte, a partir des chiffres d'un stagiaire ou d'une session.

        Le moteur s'appuie sur les tournures relevees dans les comptes rendus
        existants. Le texte renvoye est un brouillon : c'est le formateur qui
        le signe, et la reponse porte `relecture_requise` pour le rappeler.
        """
        _autoriser(request, RENDU, "service", "redact")
        corps = _corps(request)
        quoi = corps.get("type") or "fiche"
        # Une certification : modules et e-learning, pas de progression.
        if quoi == "bilan_certification":
            return Response({"rubriques": rediger_bilan_certification(
                corps.get("session") or {}, corps.get("graine"), corps.get("rubrique")),
                "relecture_requise": True})
        if quoi == "certification":
            sortie = rediger_appreciation_certification(corps.get("participant") or {}, corps.get("graine"))
            if not sortie["texte"]:
                return _erreur("chiffres insuffisants", 400)
            return Response(sortie)
        # Les remarques de session : la graine vient de l'interface, une
        # nouvelle a chaque « Autre proposition ».
        if quoi in ("progression", "acquisition", "bilan"):
            session, graine = corps.get("session") or {}, corps.get("graine")
            if quoi == "bilan":
                return Response({"rubriques": rediger_bilan(session, graine, corps.get("rubrique")),
                                 "relecture_requise": True})
            texte = (rediger_progression if quoi == "progression"
                     else rediger_acquisition)(session, graine)
            if not texte:
                return _erreur("chiffres insuffisants", 400)
            return Response({"texte": texte, "relecture_requise": True})
        participant = corps.get("participant") or {}
        genre = corps.get("genre") or participant.get("genre")
        if genre:
            participant["genre"] = genre
        try:
            # « accueil » : l'appreciation du formateur sur la fiche (page 27),
            # une tournure nouvelle a chaque graine.
            sortie = (rediger_appreciation(participant, corps.get("graine")) if quoi == "accueil"
                      else rediger(participant, corps.get("longueur", "standard")))
        except Exception:  # noqa: BLE001 — le moteur refuse une entree incomplete
            journal.info("redaction refusee", exc_info=True)
            return _erreur("rédaction impossible : données du participant incomplètes", 400)
        return Response(sortie)


# ── Journal des erreurs ────────────────────────────────────────────────

ORIGINES = ("service", "portail")


class Erreurs(APIView):
    def get(self, request):
        """Les dernieres erreurs, pour l'equipe technique seule."""
        _autoriser(request, JOURNAL, "*", "read")
        try:
            nombre = min(max(int(request.query_params.get("nombre", 200)), 1), 500)
        except ValueError:
            nombre = 200
        lignes = Erreur.objects.all()
        if request.query_params.get("origine") in ORIGINES:
            lignes = lignes.filter(origine=request.query_params["origine"])
        return Response({"erreurs": [
            {"id": e.id, "le": e.le.isoformat(), "origine": e.origine, "utilisateur": e.owner,
             "nom": e.nom, "action": e.action, "message": e.message, "detail": e.detail,
             "contexte": e.contexte}
            for e in lignes[:nombre]]})

    def post(self, request):
        """Une erreur constatee par le portail (delai, coupure, reponse en erreur)."""
        _autoriser(request, JOURNAL, "_new", "create")
        corps = _corps(request)
        action = corps.get("action")
        if not isinstance(action, str) or not action.strip():
            return _erreur("action attendue", 400)
        erreurs.noter("portail", action.strip(), corps.get("message") or "",
                      detail=corps.get("detail") or "", user=request.user,
                      contexte=corps.get("contexte"))
        return Response(status=status.HTTP_204_NO_CONTENT)

    def delete(self, request):
        """Retire du journal les erreurs choisies (`ids`), pour l'equipe technique seule."""
        _autoriser(request, JOURNAL, "*", "delete")
        ids = _corps(request).get("ids")
        if not isinstance(ids, list) or not ids or not all(isinstance(i, int) for i in ids):
            return _erreur("ids attendus", 400)
        retirees, _ = Erreur.objects.filter(id__in=ids).delete()
        return Response({"retirees": retirees})
