"""Connexion a l'admin par Keycloak : code d'autorisation + PKCE (S256), client public.

Le jeton d'acces donne les roles ; Cerbos decide des droits (cms.authz). Aucun mot de passe local.
"""
import base64
import hashlib
import logging
import secrets
import time
from urllib.parse import urlencode

import jwt
import requests
from django.conf import settings
from django.contrib.auth import get_user_model, login, logout
from django.core.cache import cache
from django.http import HttpResponse, HttpResponseBadRequest, HttpResponseRedirect
from django.utils.http import url_has_allowed_host_and_scheme
from django.views.decorators.http import require_GET

from . import authz, groupes

logger = logging.getLogger(__name__)
BACKEND = "cms.backends.OidcBackend"
_ALGOS = ["RS256"]


class OidcErreur(Exception):
    pass


def _auth_url() -> str:
    return f"{settings.CMS_OIDC_ISSUER}/protocol/openid-connect/auth"


def _interne(chemin: str) -> str:
    return f"{settings.CMS_OIDC_INTERNAL_BASE.rstrip('/')}/protocol/openid-connect/{chemin}"


def _jwks(force: bool = False) -> dict:
    cle = "cms-oidc-jwks"
    jeu = None if force else cache.get(cle)
    if jeu is None:
        r = requests.get(_interne("certs"), timeout=5)
        r.raise_for_status()
        jeu = r.json()
        cache.set(cle, jeu, 600)
    return jeu


def _verifier(jeton: str, avec_audience: bool) -> dict:
    """Signature RS256, emetteur, expiration. L'algorithme vient de notre liste, jamais du jeton."""
    try:
        kid = jwt.get_unverified_header(jeton).get("kid")
        cles = {}
        for relire in (False, True):
            cles = {k["kid"]: k for k in _jwks(force=relire).get("keys", [])}
            if kid in cles:
                break
        if kid not in cles:
            raise OidcErreur("cle de signature inconnue")
        cle = jwt.PyJWK.from_dict(cles[kid]).key
        options = {"require": ["exp", "iss"], "verify_aud": avec_audience}
        extra = {"audience": settings.CMS_OIDC_CLIENT_ID} if avec_audience else {}
        return jwt.decode(
            jeton, cle, algorithms=_ALGOS, issuer=settings.CMS_OIDC_ISSUER,
            leeway=30, options=options, **extra,
        )
    except (jwt.PyJWTError, requests.RequestException, ValueError, KeyError) as exc:
        raise OidcErreur(type(exc).__name__) from exc


def _roles(acces: dict) -> list[str]:
    return list((acces.get("realm_access") or {}).get("roles") or [])


def _jetons(donnees: dict) -> tuple[dict, dict]:
    """Verifie la reponse du point de jeton ; renvoie (id_token, access_token) decodes."""
    ident = _verifier(donnees["id_token"], avec_audience=True)
    acces = _verifier(donnees["access_token"], avec_audience=False)
    if acces.get("azp") != settings.CMS_OIDC_CLIENT_ID or acces.get("sub") != ident.get("sub"):
        raise OidcErreur("jeton d'acces d'un autre client ou d'un autre compte")
    return ident, acces


def _pkce() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(64)
    defi = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return verifier, defi


def _retour_uri(request) -> str:
    """URI de retour fixee par l'environnement, sinon celle de l'hote de la requete.

    L'admin est servi sous plusieurs hotes (zrok, IP du LAN) : l'hote est deja filtre par
    ALLOWED_HOSTS et Keycloak n'accepte que les URI declarees sur le client.
    """
    return settings.CMS_OIDC_REDIRECT_URI or request.build_absolute_uri("/cms-admin/oidc/callback/")


@require_GET
def connexion(request):
    state, nonce = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    verifier, defi = _pkce()
    suite = request.GET.get("next", "")
    if not url_has_allowed_host_and_scheme(suite, allowed_hosts={request.get_host()}, require_https=False):
        suite = ""
    retour_uri = _retour_uri(request)
    request.session["cms_oidc"] = {"state": state, "nonce": nonce, "verifier": verifier, "next": suite,
                                   "redirect": retour_uri}
    requete = urlencode({
        "client_id": settings.CMS_OIDC_CLIENT_ID, "response_type": "code", "scope": "openid profile email",
        "redirect_uri": retour_uri, "state": state, "nonce": nonce,
        "code_challenge": defi, "code_challenge_method": "S256",
    })
    return HttpResponseRedirect(f"{_auth_url()}?{requete}")


def _refuse(message: str, statut: int = 403):
    return HttpResponse(message, status=statut, content_type="text/plain; charset=utf-8")


@require_GET
def retour(request):
    attendu = request.session.pop("cms_oidc", None)
    if not attendu or not secrets.compare_digest(str(request.GET.get("state", "")), attendu["state"]):
        return HttpResponseBadRequest("Connexion expiree ou invalide, recommencez.")
    if "code" not in request.GET:
        return _refuse("Connexion refusee par l'annuaire.")
    try:
        r = requests.post(_interne("token"), timeout=5, data={
            "grant_type": "authorization_code", "code": request.GET["code"],
            "redirect_uri": attendu["redirect"], "client_id": settings.CMS_OIDC_CLIENT_ID,
            "code_verifier": attendu["verifier"],
        })
        r.raise_for_status()
        donnees = r.json()
        ident, acces = _jetons(donnees)
        if ident.get("nonce") != attendu["nonce"]:
            raise OidcErreur("nonce")
    except (OidcErreur, requests.RequestException, ValueError, KeyError) as exc:
        logger.warning("Connexion OIDC refusee : %s", type(exc).__name__)
        return _refuse("Connexion impossible.", 401)
    try:
        decisions = authz.decisions(acces["sub"], _roles(acces))
    except authz.PdpIndisponible:
        return _refuse("Service des droits indisponible, reessayez dans un instant.", 503)
    if not decisions.get(("cms_admin", "access")):
        return _refuse("Votre compte n'a pas acces a l'edition du site.")
    user = _compte(ident)
    if not groupes.appliquer(user, decisions):
        logout(request)
        return _refuse("Votre compte n'a pas acces a l'edition du site.")
    login(request, user, backend=BACKEND)
    maintenant = time.time()
    request.session.update({
        "cms_refresh": donnees.get("refresh_token", ""), "cms_id_token": donnees["id_token"],
        "cms_debut": maintenant, "cms_activite": maintenant, "cms_verifie": maintenant,
    })
    return HttpResponseRedirect(attendu["next"] or "/cms-admin/")


def _compte(ident: dict):
    """Compte local = miroir de Keycloak (cle : sub). Sans mot de passe, sans privilege Django."""
    user, _ = get_user_model().objects.get_or_create(username=ident["sub"])
    user.email = ident.get("email", "")[:254]
    user.first_name = ident.get("given_name", "")[:150]
    user.last_name = ident.get("family_name", "")[:150]
    user.is_active, user.is_staff, user.is_superuser = True, False, False
    user.set_unusable_password()
    user.save()
    return user


@require_GET
def deconnexion(request):
    id_token = request.session.get("cms_id_token", "")
    logout(request)
    if not id_token:
        return HttpResponseRedirect("/cms-admin/login/")
    requete = urlencode({
        "id_token_hint": id_token, "post_logout_redirect_uri": (settings.CMS_OIDC_LOGOUT_REDIRECT
                                                              or request.build_absolute_uri("/cms-admin/login/")),
        "client_id": settings.CMS_OIDC_CLIENT_ID,
    })
    return HttpResponseRedirect(f"{settings.CMS_OIDC_ISSUER}/protocol/openid-connect/logout?{requete}")


def renouveler(request) -> bool:
    """Revalide aupres de Keycloak (compte desactive, session revoquee) puis de Cerbos.

    True = session maintenue (groupes recalcules). False = a fermer. Leve PdpIndisponible.
    """
    refresh = request.session.get("cms_refresh")
    if not refresh:
        return False
    try:
        r = requests.post(_interne("token"), timeout=5, data={
            "grant_type": "refresh_token", "refresh_token": refresh,
            "client_id": settings.CMS_OIDC_CLIENT_ID,
        })
        if r.status_code in (400, 401):
            return False  # session Keycloak finie ou compte coupe
        r.raise_for_status()
        donnees = r.json()
        acces = _verifier(donnees["access_token"], avec_audience=False)
    except (OidcErreur, requests.RequestException, ValueError, KeyError):
        return False
    if acces.get("sub") != request.user.username:
        return False
    decisions = authz.decisions(acces["sub"], _roles(acces))
    if not groupes.appliquer(request.user, decisions):
        return False
    request.session["cms_refresh"] = donnees.get("refresh_token", refresh)
    request.session["cms_verifie"] = time.time()
    return True
