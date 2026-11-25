"""Lot 2 : identite (Keycloak PKCE), droits (Cerbos), groupes Wagtail, plus de login local."""
import time
from urllib.parse import parse_qs, urlparse

import jwt
import pytest
import requests
from cryptography.hazmat.primitives.asymmetric import rsa
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.cache import cache
from django.test import Client
from django.urls import resolve
from jwt.algorithms import RSAAlgorithm
from wagtail.models import GroupPagePermission

from cms import authz, groupes, oidc

ISSUER = "http://localhost:8088/auth/realms/cfao"
CLIENT = "cfao-cms"
CLE = rsa.generate_private_key(public_exponent=65537, key_size=2048)
AUTRE_CLE = rsa.generate_private_key(public_exponent=65537, key_size=2048)


def _jwk(cle, kid):
    jwk = RSAAlgorithm.to_jwk(cle.public_key(), as_dict=True)
    return {**jwk, "kid": kid, "alg": "RS256", "use": "sig"}


JWKS = {"keys": [_jwk(CLE, "k1")]}


class Rep:
    def __init__(self, statut=200, corps=None):
        self.status_code, self._corps = statut, corps or {}

    def json(self):
        return self._corps

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(str(self.status_code))


def _jeton(claims, cle=CLE, kid="k1"):
    base = {"iss": ISSUER, "exp": int(time.time()) + 600, "sub": "u-1"}
    return jwt.encode({**base, **claims}, cle, algorithm="RS256", headers={"kid": kid})


def _reponse_jetons(roles, nonce, **surcharge):
    ident = {"aud": CLIENT, "nonce": nonce, "given_name": "Awa", "family_name": "Diop",
             "email": "awa@example.org", **surcharge.get("ident", {})}
    acces = {"azp": CLIENT, "aud": "account", "realm_access": {"roles": roles}, **surcharge.get("acces", {})}
    cle = surcharge.get("cle", CLE)
    return {"id_token": _jeton(ident, cle), "access_token": _jeton(acces, cle), "refresh_token": "r1"}


def _decisions(sub, roles):
    """Miroir des politiques cerbos/policies/resource_policies/cms (les tests Cerbos les prouvent)."""
    pub, red = "content_publisher" in roles, "content_editor" in roles
    return {("cms_admin", "access"): pub or red, ("cms_article", "create"): pub or red,
            ("cms_article", "publish"): pub, ("cms_media", "create"): pub or red}


class Monde:
    """Keycloak et Cerbos simules ; permet de changer les roles entre deux verifications."""

    def __init__(self):
        self.roles = ["content_editor"]
        self.pdp_en_panne = False
        self.refresh = Rep(200)
        self.jetons = None
        self.nonce = None

    def post(self, url, data=None, **kw):
        if data["grant_type"] == "authorization_code":
            self.dernier_verifier = data["code_verifier"]
            self.dernier_redirect = data["redirect_uri"]
            return Rep(200, self.jetons or _reponse_jetons(self.roles, self.nonce))
        if self.refresh.status_code != 200:
            return self.refresh
        acces = _jeton({"azp": CLIENT, "aud": "account", "realm_access": {"roles": self.roles}})
        return Rep(200, {"access_token": acces, "refresh_token": "r2"})

    def get(self, url, **kw):
        return Rep(200, JWKS)

    def pdp(self, sub, roles):
        if self.pdp_en_panne:
            raise authz.PdpIndisponible
        return _decisions(sub, roles)


@pytest.fixture
def monde(monkeypatch):
    cache.clear()
    m = Monde()
    monkeypatch.setattr(oidc.requests, "post", m.post)
    monkeypatch.setattr(oidc.requests, "get", m.get)
    monkeypatch.setattr(authz, "decisions", m.pdp)
    return m


def _se_connecter(monde, client=None, **kw):
    client = client or Client()
    r = client.get("/cms-admin/login/")
    q = parse_qs(urlparse(r["Location"]).query)
    monde.nonce = q["nonce"][0]
    r = client.get("/cms-admin/oidc/callback/", {"code": "c", "state": q["state"][0], **kw})
    return client, r, q


@pytest.mark.django_db
def test_login_part_vers_keycloak_en_pkce(monde):
    r = Client().get("/cms-admin/login/?next=https://evil.example/x")
    assert r.status_code == 302
    url = urlparse(r["Location"])
    assert f"{url.scheme}://{url.netloc}{url.path}" == ISSUER + "/protocol/openid-connect/auth"
    q = parse_qs(url.query)
    assert q["client_id"] == [CLIENT] and q["response_type"] == ["code"]
    assert q["code_challenge_method"] == ["S256"] and q["state"] and q["nonce"]


@pytest.mark.django_db
def test_le_verifier_envoye_correspond_au_defi(monde):
    import base64
    import hashlib

    _, _, q = _se_connecter(monde)
    attendu = base64.urlsafe_b64encode(hashlib.sha256(monde.dernier_verifier.encode()).digest()).rstrip(b"=")
    assert q["code_challenge"] == [attendu.decode()]


@pytest.mark.django_db
def test_publieur_connecte_groupe_publieurs_sans_privilege_django(monde):
    monde.roles = ["content_publisher", "learner"]
    client, r, _ = _se_connecter(monde)
    assert r.status_code == 302 and r["Location"] == "/cms-admin/"
    user = get_user_model().objects.get(username="u-1")
    assert [g.name for g in user.groups.all()] == [groupes.PUBLIEURS]
    assert not user.is_superuser and not user.is_staff and not user.has_usable_password()
    assert (user.first_name, user.email) == ("Awa", "awa@example.org")
    assert client.get("/cms-admin/").status_code == 200


@pytest.mark.django_db
def test_redacteur_ne_publie_pas(monde):
    monde.roles = ["content_editor"]
    _se_connecter(monde)
    user = get_user_model().objects.get(username="u-1")
    assert [g.name for g in user.groups.all()] == [groupes.REDACTEURS]
    codes = set(GroupPagePermission.objects.filter(group__name=groupes.REDACTEURS)
                .values_list("permission__codename", flat=True))
    assert "add_page" in codes and "publish_page" not in codes and "bulk_delete_page" not in codes
    codes_pub = set(GroupPagePermission.objects.filter(group__name=groupes.PUBLIEURS)
                    .values_list("permission__codename", flat=True))
    assert "publish_page" in codes_pub


@pytest.mark.django_db
@pytest.mark.parametrize("roles", [["learner"], ["superadmin"], ["platform_ops"], []])
def test_sans_role_cms_acces_refuse_et_aucune_session(monde, roles):
    monde.roles = roles
    client, r, _ = _se_connecter(monde)
    assert r.status_code == 403
    assert not get_user_model().objects.exists()
    assert client.get("/cms-admin/").status_code == 302  # renvoye vers le login


@pytest.mark.django_db
def test_etat_inconnu_ou_rejoue_refuse(monde):
    client = Client()
    client.get("/cms-admin/login/")
    assert client.get("/cms-admin/oidc/callback/", {"code": "c", "state": "faux"}).status_code == 400
    assert client.get("/cms-admin/oidc/callback/", {"code": "c", "state": "faux"}).status_code == 400


@pytest.mark.django_db
@pytest.mark.parametrize("cas", ["autre_cle", "mauvais_emetteur", "mauvais_client", "autre_azp", "mauvais_nonce", "expire"])
def test_jetons_invalides_refuses(monde, cas):
    def fabrique(nonce):
        roles = ["content_publisher"]
        if cas == "autre_cle":
            return _reponse_jetons(roles, nonce, cle=AUTRE_CLE)
        if cas == "mauvais_emetteur":
            return _reponse_jetons(roles, nonce, ident={"iss": "http://evil.example/realms/cfao"})
        if cas == "mauvais_client":
            return _reponse_jetons(roles, nonce, ident={"aud": "cfao-portail-web"})
        if cas == "autre_azp":
            return _reponse_jetons(roles, nonce, acces={"azp": "cfao-portail-web"})
        if cas == "expire":
            return _reponse_jetons(roles, nonce, ident={"exp": int(time.time()) - 3600})
        return _reponse_jetons(roles, "nonce-d-un-autre")

    client = Client()
    r = client.get("/cms-admin/login/")
    q = parse_qs(urlparse(r["Location"]).query)
    monde.jetons = fabrique(q["nonce"][0])
    r = client.get("/cms-admin/oidc/callback/", {"code": "c", "state": q["state"][0]})
    assert r.status_code == 401
    assert not get_user_model().objects.exists()


@pytest.mark.django_db
def test_pdp_en_panne_a_la_connexion_503(monde):
    monde.pdp_en_panne = True
    _, r, _ = _se_connecter(monde)
    assert r.status_code == 503


# -- Plus de login local -------------------------------------------------------------------

def test_login_wagtail_est_celui_de_keycloak():
    assert resolve("/cms-admin/login/").func is oidc.connexion
    assert resolve("/cms-admin/logout/").func is oidc.deconnexion


def test_aucun_backend_a_mot_de_passe(settings):
    assert settings.AUTHENTICATION_BACKENDS == ["cms.backends.OidcBackend"]
    assert settings.WAGTAIL_PASSWORD_MANAGEMENT_ENABLED is False
    assert settings.WAGTAIL_PASSWORD_RESET_ENABLED is False


@pytest.mark.django_db
def test_mot_de_passe_local_n_ouvre_rien():
    get_user_model().objects.create_user("local", password="Motdepasse-12345")
    c = Client()
    assert c.login(username="local", password="Motdepasse-12345") is False
    assert c.post("/cms-admin/login/", {"username": "local", "password": "Motdepasse-12345"}).status_code == 405
    assert c.get("/cms-admin/").status_code == 302


@pytest.mark.django_db
def test_superuser_django_refuse_meme_avec_session_forcee():
    su = get_user_model().objects.create_superuser("root", "r@example.org", "Motdepasse-12345")
    c = Client()
    c.force_login(su, backend="cms.backends.OidcBackend")
    r = c.get("/cms-admin/")
    assert r.status_code == 302 and "/cms-admin/login/" in r["Location"]


# -- Session et reverification -------------------------------------------------------------

@pytest.mark.django_db
def test_inactivite_ferme_la_session(monde, settings):
    monde.roles = ["content_publisher"]
    client, _, _ = _se_connecter(monde)
    s = client.session
    s["cms_activite"] = time.time() - settings.CMS_SESSION_IDLE_S - 5
    s.save()
    assert client.get("/cms-admin/").status_code == 302
    assert client.get("/cms-admin/").status_code == 302  # et reste ferme


@pytest.mark.django_db
def test_duree_maximale_ferme_la_session(monde, settings):
    monde.roles = ["content_publisher"]
    client, _, _ = _se_connecter(monde)
    s = client.session
    s["cms_debut"] = time.time() - settings.CMS_SESSION_MAX_S - 5
    s.save()
    assert client.get("/cms-admin/")["Location"].endswith("/cms-admin/login/")


def _vieillir(client, secondes=10_000):
    s = client.session
    s["cms_verifie"] = time.time() - secondes
    s.save()


@pytest.mark.django_db
def test_reverification_recalcule_les_groupes(monde):
    monde.roles = ["content_editor"]
    client, _, _ = _se_connecter(monde)
    monde.roles = ["content_publisher"]
    _vieillir(client)
    assert client.get("/cms-admin/").status_code == 200
    user = get_user_model().objects.get(username="u-1")
    assert [g.name for g in user.groups.all()] == [groupes.PUBLIEURS]


@pytest.mark.django_db
def test_role_retire_coupe_la_session_et_les_groupes(monde):
    monde.roles = ["content_publisher"]
    client, _, _ = _se_connecter(monde)
    monde.roles = ["learner"]
    _vieillir(client)
    assert client.get("/cms-admin/").status_code == 302
    assert not get_user_model().objects.get(username="u-1").groups.exists()


@pytest.mark.django_db
def test_compte_coupe_dans_keycloak_coupe_la_session(monde):
    monde.roles = ["content_publisher"]
    client, _, _ = _se_connecter(monde)
    monde.refresh = Rep(400, {"error": "invalid_grant"})
    _vieillir(client)
    assert client.get("/cms-admin/").status_code == 302


@pytest.mark.django_db
def test_pdp_en_panne_pendant_la_session_503_sans_deconnexion(monde):
    monde.roles = ["content_publisher"]
    client, _, _ = _se_connecter(monde)
    monde.pdp_en_panne = True
    _vieillir(client)
    assert client.get("/cms-admin/").status_code == 503
    monde.pdp_en_panne = False
    assert client.get("/cms-admin/").status_code == 200


@pytest.mark.django_db
def test_deconnexion_passe_par_keycloak_avec_l_id_token(monde):
    monde.roles = ["content_publisher"]
    client, _, _ = _se_connecter(monde)
    r = client.get("/cms-admin/logout/")
    assert r["Location"].startswith(ISSUER + "/protocol/openid-connect/logout?")
    assert "id_token_hint=" in r["Location"]
    assert client.get("/cms-admin/").status_code == 302


# -- Cerbos et groupes ---------------------------------------------------------------------

def test_decisions_interroge_cerbos_et_lit_les_effets(monkeypatch):
    envoye = {}

    def faux_post(url, json=None, timeout=None):
        envoye.update(url=url, json=json)
        return Rep(200, {"results": [
            {"resource": {"kind": "cms_admin"}, "actions": {"access": "EFFECT_ALLOW"}},
            {"resource": {"kind": "cms_article"}, "actions": {"create": "EFFECT_ALLOW", "publish": "EFFECT_DENY"}},
            {"resource": {"kind": "cms_media"}, "actions": {"create": "EFFECT_ALLOW"}},
        ]})

    monkeypatch.setattr(authz.requests, "post", faux_post)
    d = authz.decisions("u-1", ["content_editor"])
    assert envoye["url"].endswith("/api/check/resources")
    assert envoye["json"]["principal"] == {"id": "u-1", "roles": ["content_editor"], "attr": {}}
    assert d[("cms_admin", "access")] and d[("cms_article", "create")] and not d[("cms_article", "publish")]


def test_decisions_pdp_injoignable_leve(monkeypatch):
    def panne(*a, **k):
        raise requests.ConnectionError

    monkeypatch.setattr(authz.requests, "post", panne)
    with pytest.raises(authz.PdpIndisponible):
        authz.decisions("u-1", ["content_editor"])


@pytest.mark.django_db
def test_groupes_idempotents_et_publieur_superieur_au_redacteur():
    groupes.assurer_groupes()
    groupes.assurer_groupes()
    assert Group.objects.filter(name__in=groupes.GEREES).count() == 2
    perms = {n: set(Group.objects.get(name=n).permissions.values_list("codename", flat=True)) for n in groupes.GEREES}
    assert perms[groupes.REDACTEURS] == perms[groupes.PUBLIEURS] == {"access_admin"}
    nb = {n: GroupPagePermission.objects.filter(group__name=n).count() for n in groupes.GEREES}
    assert nb[groupes.PUBLIEURS] > nb[groupes.REDACTEURS]


@pytest.mark.django_db
@pytest.mark.parametrize("hote", ["academy-portail.shares.zrok.io", "192.168.10.155:8444"])
def test_uri_de_retour_suit_l_hote_et_reste_la_meme_a_l_echange(monde, settings, hote):
    settings.ALLOWED_HOSTS = [hote.split(":")[0]]
    settings.SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    c = Client(HTTP_HOST=hote, HTTP_X_FORWARDED_PROTO="https")
    _, r, q = _se_connecter(monde, c)
    attendu = f"https://{hote}/cms-admin/oidc/callback/"
    assert q["redirect_uri"] == [attendu] and monde.dernier_redirect == attendu
    assert r.status_code == 302


@pytest.mark.django_db
def test_hote_non_autorise_refuse_avant_keycloak(monde, settings):
    settings.ALLOWED_HOSTS = ["academy-portail.shares.zrok.io"]
    assert Client(HTTP_HOST="evil.example").get("/cms-admin/login/").status_code == 400
