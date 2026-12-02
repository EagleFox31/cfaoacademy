"""Administration des comptes locaux (D4) : reservee au superadmin.

Creer un compte, changer ses roles ou son nom, le desactiver ou le
reactiver (jamais de suppression), lui donner un nouveau mot de passe tire
au hasard, montre une seule fois. Un compte cree ici vit dans la base des
comptes (`COMPTES_LOCAUX`, origine `ecran`) ; un compte de `PROFILS_LOCAUX`
n'y recoit que ses retouches (origine `fichier`). Chaque action est tracee
(qui, quoi, sur quel compte, quand), jamais un mot de passe, dans la meme
transaction que l'ecriture. Le superadmin ne peut ni se desactiver ni se
retirer son role, et le dernier superadmin actif ne peut pas disparaitre.
Un nouvel identifiant ne reprend jamais un id deja vu (fichier, base,
traces, donnees des comptes rendus) : il heriterait de ses droits.
"""
import os
import re

from django.conf import settings
from rest_framework.response import Response
from rest_framework.views import APIView

from core.auth import comptes
from core.auth.identity import (RETOUCHES, _fusion, comptes_locaux, empreinte_fichier, fichier_lisible,
                                profils_fichier, profils_locaux)

from . import models
from .views import _autoriser, _corps, _erreur

COMPTE_LOCAL = "compte_local"
ROLES = ("trainer", "ki", "pic", "lecteur_cr", "admin_referentiel", "superadmin")
IDENTIFIANT = re.compile(r"^[a-z0-9][a-z0-9._-]{1,63}$")
NOM_MAX = 80
SANS_CACHE = {"Cache-Control": "no-store"}
# Les champs qui portent l'id d'un compte : un id qui y figure est pris.
CHAMPS_ID = (
    (models.Brouillon, "owner"), (models.Suppression, "owner"), (models.Photo, "owner"),
    (models.TacheRapport, "owner"), (models.Erreur, "owner"), (models.Animation, "formateur_id"),
    (models.ImportReferentiel, "auteur"), (models.Verrou, "detenteur"),
    (models.HistoriqueCompteRendu, "auteur"), (models.Appel, "modifie_par"),
    (models.Appel, "valide_par"), (models.Presence, "justificatif_par"),
    (models.HistoriqueAppel, "auteur"),
)
# Le compte technique (commande `compte_technique`) peut naitre apres coup ;
# `anonymous` et `demo-user` sont les ids de repli de l'authentification.
RESERVES = ("equipe.technique", "anonymous", "demo-user")


def _gere_ici():
    """Les comptes ne se gerent ici qu'avec une base des comptes, hors mode integre."""
    return settings.DEPLOYMENT_MODE != "integrated" and bool(settings.COMPTES_LOCAUX)


def _hors_mode():
    return _erreur("les comptes sont gérés par la plateforme", 409)


def _empeche():
    """La reponse qui empeche d'ecrire, ou None.

    Un fichier des profils illisible passerait pour vide : ses identifiants
    sembleraient libres et ses retouches orphelines.
    """
    if not _gere_ici():
        return _hors_mode()
    if not fichier_lisible():
        return _erreur("le fichier des profils est illisible : réessayez plus tard", 503)
    return None


def _ligne(profil, actif):
    portes = [r for r in (profil.get("roles") or []) if isinstance(r, str)]
    return {"identifiant": str(profil.get("identifiant", "")).lower(), "id": profil.get("id"),
            "firstName": profil.get("firstName", ""), "lastName": profil.get("lastName", ""),
            "roles": [r for r in ROLES if r in portes],
            "autresRoles": [r for r in portes if r not in ROLES], "actif": bool(actif)}


def _trouver(identifiant, fusion=None):
    identifiant = (identifiant or "").strip().lower()
    return next(((p, a) for p, a in (comptes_locaux() if fusion is None else fusion)
                 if str(p.get("identifiant", "")).lower() == identifiant), (None, None))


def _roles(valeur):
    """Les roles demandes, dans l'ordre de ROLES, ou None s'ils ne sont pas valables."""
    if not isinstance(valeur, list) or not valeur or not all(isinstance(r, str) for r in valeur):
        return None
    roles = [r for r in ROLES if r in valeur]
    return roles if len(roles) == len(set(valeur)) else None


def _nom(valeur):
    texte = " ".join(str(valeur or "").split())
    return texte if 0 < len(texte) <= NOM_MAX else None


def _nom_de(ident, profils):
    p = profils.get(ident) or {}
    return f"{p.get('firstName', '')} {p.get('lastName', '')}".strip() or ident


def _noms_de(lignes):
    """Identifiants et ids de la base, lignes sans origine comprises."""
    noms = set()
    for identifiant, ligne in lignes.items():
        noms.add(identifiant.lower())
        if (ligne["profil"] or {}).get("id"):
            noms.add(str(ligne["profil"]["id"]).lower())
    return noms


def _deja_pris(nom):
    """Vrai si `nom` a deja servi d'identifiant ou d'id, ou s'il est reserve."""
    reserves = {*RESERVES, os.environ.get("CR_COMPTE_TECHNIQUE", "").strip().lower()} - {""}
    pris = set(reserves) | _noms_de(comptes.lignes()) | comptes.identifiants_traces()
    for p in profils_fichier():
        pris |= {str(p.get("identifiant", "")).lower(), str(p.get("id", "")).lower()}
    if nom in pris:
        return True
    return any(m.objects.filter(**{f"{champ}__iexact": nom}).exists() for m, champ in CHAMPS_ID)


def _superadmins_actifs(fusion, sauf):
    return [p for p, a in fusion if a and "superadmin" in (p.get("roles") or [])
            and str(p.get("identifiant", "")).lower() != sauf]


class Comptes(APIView):
    def get(self, request):
        _autoriser(request, COMPTE_LOCAL, "*", "read")
        if not _gere_ici():
            return _hors_mode()
        lignes = sorted((_ligne(p, a) for p, a in comptes_locaux() if p.get("identifiant")),
                        key=lambda x: (not x["actif"], x["lastName"].lower(), x["firstName"].lower(),
                                       x["identifiant"]))
        profils = {p.get("id"): p for p in profils_locaux()}
        traces = [{**t, "auteurNom": _nom_de(t["auteur"], profils)} for t in comptes.traces()]
        return Response({"comptes": lignes, "traces": traces, "roles": list(ROLES)})

    def post(self, request):
        _autoriser(request, COMPTE_LOCAL, "_new", "create")
        if (refus := _empeche()) is not None:
            return refus
        corps = _corps(request)
        identifiant = str(corps.get("identifiant") or "").strip().lower()
        if not IDENTIFIANT.match(identifiant):
            return _erreur("identifiant : 2 à 64 caractères, lettres minuscules, chiffres, . _ -", 400)
        prenom, nom = _nom(corps.get("firstName")), _nom(corps.get("lastName"))
        roles = _roles(corps.get("roles"))
        if not prenom or not nom:
            return _erreur("prénom et nom obligatoires", 400)
        if roles is None:
            return _erreur("au moins un rôle, parmi ceux proposés", 400)
        if _deja_pris(identifiant):
            return _erreur("cet identifiant existe déjà", 409)

        def controle(lignes):
            # Relu dans la transaction : une creation simultanee du meme id echoue.
            if identifiant in _noms_de(lignes):
                raise comptes.Refus("cet identifiant existe déjà")

        mot_de_passe = comptes.tirer_mot_de_passe()
        profil = {"id": identifiant, "roles": roles, "firstName": prenom, "lastName": nom,
                  "scopeNodes": [], "brands": [], "origine": "ecran"}
        try:
            comptes.creer(identifiant, profil, mot_de_passe, request.user.id,
                          "creation (roles : " + ", ".join(roles) + ")", controle)
        except (comptes.Existe, comptes.Refus):
            return _erreur("cet identifiant existe déjà", 409)
        return Response({"compte": _ligne({**profil, "identifiant": identifiant}, True),
                         "motDePasse": mot_de_passe}, status=201, headers=SANS_CACHE)


class Compte(APIView):
    def patch(self, request, identifiant):
        _autoriser(request, COMPTE_LOCAL, identifiant, "update")
        if (refus := _empeche()) is not None:
            return refus
        profil, actif = _trouver(identifiant)
        if profil is None:
            return _erreur("compte inconnu", 404)
        identifiant = str(profil["identifiant"]).lower()
        corps, soi = _corps(request), profil.get("id") == request.user.id
        anciens = [r for r in (profil.get("roles") or []) if isinstance(r, str)]
        nouveau, actions = dict(profil), []
        if "roles" in corps:
            roles = _roles(corps.get("roles"))
            if roles is None:
                return _erreur("au moins un rôle, parmi ceux proposés", 400)
            if soi and "superadmin" in anciens and "superadmin" not in roles:
                return _erreur("vous ne pouvez pas retirer votre propre rôle superadmin", 409)
            # Les roles que l'ecran ne connait pas restent au compte.
            if roles != [r for r in ROLES if r in anciens]:
                nouveau["roles"] = roles + [r for r in anciens if r not in ROLES]
                actions.append("roles : " + ", ".join(roles))
        for cle in ("firstName", "lastName"):
            if cle in corps:
                valeur = _nom(corps.get(cle))
                if not valeur:
                    return _erreur("prénom et nom obligatoires", 400)
                if valeur != profil.get(cle):
                    nouveau[cle] = valeur
                    actions.append("nom")
        etat = None
        if "actif" in corps:
            if not isinstance(corps.get("actif"), bool):
                return _erreur("actif : vrai ou faux", 400)
            if soi and not corps["actif"]:
                return _erreur("vous ne pouvez pas désactiver votre propre compte", 409)
            if corps["actif"] != actif:
                etat = corps["actif"]
                actions.append("reactivation" if etat else "desactivation")
        if not actions:
            return Response({"compte": _ligne(nouveau, actif)})

        du_fichier = next((p for p in profils_fichier()
                           if str(p.get("identifiant", "")).lower() == identifiant), None)
        a_ecrire = None
        if nouveau != profil:
            a_ecrire = ({"origine": "fichier", "base": empreinte_fichier(du_fichier),
                         **{k: nouveau[k] for k in RETOUCHES if k in nouveau}}
                        if du_fichier else
                        {**{k: v for k, v in nouveau.items() if k != "identifiant"}, "origine": "ecran"})
        perd = etat is False or ("superadmin" in anciens and "superadmin" not in nouveau.get("roles", []))

        def controle(lignes):
            # Relu dans la transaction. Le profil ecrit part de la lecture
            # faite avant : si le compte a change depuis, l'ecrire effacerait
            # l'autre modification. Et deux retraits simultanes ne laissent
            # pas le module sans superadmin actif.
            fusion = _fusion(lignes)
            courant, courant_actif = _trouver(identifiant, fusion)
            if courant != profil or courant_actif != actif:
                raise comptes.Refus("le compte vient d'être modifié : rechargez la page")
            est_super = courant_actif and "superadmin" in ((courant or {}).get("roles") or [])
            if perd and est_super and not _superadmins_actifs(fusion, identifiant):
                raise comptes.Refus("le dernier superadmin actif ne peut pas être retiré")

        try:
            comptes.appliquer(identifiant, request.user.id, list(dict.fromkeys(actions)),
                              profil=a_ecrire, actif=etat, controle=controle)
        except comptes.Refus as e:
            return _erreur(str(e), 409)
        return Response({"compte": _ligne(nouveau, actif if etat is None else etat)})


class MotDePasse(APIView):
    def post(self, request, identifiant):
        _autoriser(request, COMPTE_LOCAL, identifiant, "update")
        if (refus := _empeche()) is not None:
            return refus
        profil, _ = _trouver(identifiant)
        if profil is None:
            return _erreur("compte inconnu", 404)
        identifiant = str(profil["identifiant"]).lower()
        mot_de_passe = comptes.tirer_mot_de_passe()
        comptes.changer_mot_de_passe(identifiant, mot_de_passe, auteur=request.user.id)
        return Response({"motDePasse": mot_de_passe}, headers=SANS_CACHE)
