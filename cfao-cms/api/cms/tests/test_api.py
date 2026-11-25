"""Lot 3 : API publique en lecture seule, contrat, apercu signe. Un brouillon ne sort jamais en public."""
import json
import time
from pathlib import Path

import jsonschema
import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core import signing
from django.test import Client
from wagtail.models import Locale, Page, PageViewRestriction

from cms import api, groupes
from cms.models import ArticleIndexPage, ArticlePage

pytestmark = pytest.mark.django_db
CONTRAT = json.loads((Path(__file__).resolve().parents[2] / "contrat" / "articles.v1.json").read_text("utf-8"))


def _valider(donnees, definition):
    schema = {**CONTRAT, "$ref": f"#/$defs/{definition}"}
    jsonschema.Draft202012Validator(schema).validate(donnees)


@pytest.fixture
def index():
    for code in ("en", "pt"):
        Locale.objects.get_or_create(language_code=code)
    racine = Page.get_first_root_node()
    return racine.add_child(instance=ArticleIndexPage(title="Articles", slug="articles"))


def _article(index, slug="atelier-hino", titre="Atelier Hino", publier=True, **champs):
    corps = champs.pop("corps", [
        ("paragraphe", "<p>Premier paragraphe.</p>"),
        ("video_youtube", "https://www.youtube.com/watch?v=abc"),
        ("paragraphe", "<p>Second paragraphe.</p>"),
    ])
    page = ArticlePage(title=titre, slug=slug, resume="Douze techniciens formés.", categorie="formation",
                       marque="HINO", tonalite="t2", corps=corps, live=False, **champs)
    index.add_child(instance=page)
    revision = page.save_revision()
    if publier:
        revision.publish()
    return ArticlePage.objects.get(pk=page.pk)


def _traduire(page, code, titre, publier=True):
    trad = page.copy_for_translation(Locale.objects.get(language_code=code), copy_parents=True)
    trad.title = titre
    revision = trad.save_revision()
    if publier:
        revision.publish()
    return trad


# -- Lecture publique ----------------------------------------------------------------------

def test_liste_publique_au_format_du_front_et_du_contrat(index):
    _article(index)
    r = Client().get("/api/v1/cms/articles")
    assert r.status_code == 200
    assert r["Cache-Control"].startswith("public, max-age=60")
    assert "Cookie" not in r.get("Vary", "")
    corps = r.json()
    _valider(corps, "liste")
    a = corps["articles"][0]
    assert (a["id"], a["cat"], a["brand"], a["tone"], a["lang"], a["fallback"]) == (
        "atelier-hino", "Formation", "HINO", "t2", "fr", False)
    assert a["contenu"] == "Premier paragraphe.\n\nSecond paragraphe."
    assert a["videos"] == {"count": 1, "urls": ["https://www.youtube.com/watch?v=abc"]}
    assert a["seo"]["url"].endswith("/actualites/atelier-hino") and a["readtime"] == "1 min"


def test_detail_valide_le_contrat(index):
    _article(index)
    r = Client().get("/api/v1/cms/articles/atelier-hino")
    assert r.status_code == 200
    _valider(r.json(), "article")


def test_brouillon_jamais_publie_absent_partout(index):
    _article(index, slug="brouillon", titre="Secret", publier=False)
    c = Client()
    assert c.get("/api/v1/cms/articles").json()["count"] == 0
    r = c.get("/api/v1/cms/articles/brouillon")
    assert r.status_code == 404 and r["Cache-Control"].startswith("no-store")


def test_brouillon_d_un_article_en_ligne_ne_fuit_pas(index):
    page = _article(index)
    page.title = "Titre du brouillon"
    page.save_revision()  # nouvelle revision non publiee
    c = Client()
    assert c.get("/api/v1/cms/articles/atelier-hino").json()["titre"] == "Atelier Hino"
    assert "Titre du brouillon" not in c.get("/api/v1/cms/articles").content.decode()


def test_article_depublie_disparait(index):
    page = _article(index)
    page.unpublish()
    assert Client().get("/api/v1/cms/articles/atelier-hino").status_code == 404


def test_article_a_acces_restreint_jamais_public(index):
    page = _article(index)
    PageViewRestriction.objects.create(page=page, restriction_type="password", password="x")
    c = Client()
    assert c.get("/api/v1/cms/articles").json()["count"] == 0
    assert c.get("/api/v1/cms/articles/atelier-hino").status_code == 404


def test_traduction_absente_ou_en_brouillon_repli_francais(index):
    page = _article(index)
    _traduire(page, "pt", "Oficina Hino", publier=False)
    for lang in ("en", "pt"):
        a = Client().get("/api/v1/cms/articles/atelier-hino", {"lang": lang}).json()
        assert (a["lang"], a["fallback"], a["titre"]) == (lang, True, "Atelier Hino")


def test_traduction_publiee_servie_sous_le_slug_francais(index):
    page = _article(index)
    _traduire(page, "en", "Hino workshop")
    liste = Client().get("/api/v1/cms/articles", {"lang": "en"}).json()
    assert liste["count"] == 1  # la traduction ne double pas la liste
    a = liste["articles"][0]
    assert (a["id"], a["titre"], a["fallback"]) == ("atelier-hino", "Hino workshop", False)


def test_langue_inconnue_400(index):
    r = Client().get("/api/v1/cms/articles", {"lang": "de"})
    assert r.status_code == 400 and r["Cache-Control"].startswith("no-store")
    _valider(r.json(), "erreur")


@pytest.mark.parametrize("methode", ["post", "put", "patch", "delete"])
def test_api_refuse_les_ecritures(index, methode):
    _article(index)
    c = Client(enforce_csrf_checks=True)  # comme en prod : 405, jamais un 403 CSRF
    for url in ("/api/v1/cms/articles", "/api/v1/cms/articles/atelier-hino", "/api/v1/cms/apercu"):
        assert getattr(c, methode)(url).status_code == 405


def test_head_accepte_comme_get(index):
    _article(index)
    r = Client().head("/api/v1/cms/articles")
    assert r.status_code == 200 and r["Cache-Control"].startswith("public")


# -- Apercu signe -------------------------------------------------------------------------

def test_apercu_montre_le_brouillon_sans_cache(index):
    page = _article(index)
    page.title = "Titre du brouillon"
    page.save_revision()
    r = Client().get("/api/v1/cms/apercu", {"jeton": api.jeton_apercu(ArticlePage.objects.get(pk=page.pk))})
    assert r.status_code == 200
    assert r["Cache-Control"].startswith("no-store") and "noindex" in r["X-Robots-Tag"]
    corps = r.json()
    assert corps["titre"] == "Titre du brouillon" and corps["apercu"] is True
    _valider(corps, "article")


def test_apercu_d_un_article_jamais_publie(index):
    page = _article(index, slug="inedit", titre="Inédit", publier=False)
    r = Client().get("/api/v1/cms/apercu", {"jeton": api.jeton_apercu(page)})
    assert r.status_code == 200 and r.json()["titre"] == "Inédit"


@pytest.mark.parametrize("jeton", ["", "faux", "abc:def:ghi"])
def test_apercu_jeton_invalide_403(index, jeton):
    r = Client().get("/api/v1/cms/apercu", {"jeton": jeton})
    assert r.status_code == 403 and r["Cache-Control"].startswith("no-store")


def test_apercu_jeton_d_une_autre_cle_refuse(index):
    page = _article(index)
    faux = signing.dumps({"p": page.pk, "r": page.latest_revision_id}, salt=api.SEL_APERCU, key="autre-cle")
    assert Client().get("/api/v1/cms/apercu", {"jeton": faux}).status_code == 403


def test_apercu_revision_d_une_autre_page_refusee(index):
    a = _article(index)
    b = _article(index, slug="autre", titre="Autre")
    melange = signing.dumps({"p": a.pk, "r": b.latest_revision_id}, salt=api.SEL_APERCU)
    assert Client().get("/api/v1/cms/apercu", {"jeton": melange}).status_code == 403


def test_apercu_expire_410(index, settings):
    page = _article(index)
    jeton = api.jeton_apercu(page)
    settings.CMS_APERCU_TTL_S = 0
    time.sleep(1.1)
    r = Client().get("/api/v1/cms/apercu", {"jeton": jeton})
    assert r.status_code == 410 and r["Cache-Control"].startswith("no-store")


# -- Bouton d'apercu dans l'admin --------------------------------------------------------

def _connecte(groupe=None):
    groupes.assurer_groupes()
    user = get_user_model().objects.create(username=f"sub-{groupe or 'aucun'}")
    if groupe:
        user.groups.add(Group.objects.get(name=groupe))
    c = Client()
    c.force_login(user, backend="cms.backends.OidcBackend")
    s = c.session
    s.update({"cms_debut": time.time(), "cms_activite": time.time(), "cms_verifie": time.time(),
              "cms_refresh": "r"})
    s.save()
    return c


def test_bouton_apercu_redirige_vers_le_front_avec_un_jeton_valide(index, settings):
    page = _article(index)
    r = _connecte(groupes.REDACTEURS).get(f"/cms-admin/cms/apercu/{page.pk}/")
    assert r.status_code == 302 and r["Location"].startswith(settings.CMS_APERCU_FRONT_URL + "?jeton=")
    jeton = r["Location"].split("jeton=", 1)[1]
    from urllib.parse import unquote
    assert Client().get("/api/v1/cms/apercu", {"jeton": unquote(jeton)}).status_code == 200


def test_bouton_apercu_refuse_sans_droit_d_edition(index):
    page = _article(index)
    r = _connecte(None).get(f"/cms-admin/cms/apercu/{page.pk}/")
    assert r.status_code in (302, 403)
    assert "jeton=" not in r.get("Location", "")


def test_bouton_apercu_refuse_aux_anonymes(index):
    page = _article(index)
    r = Client().get(f"/cms-admin/cms/apercu/{page.pk}/")
    assert r.status_code == 302 and "/cms-admin/login/" in r["Location"]
