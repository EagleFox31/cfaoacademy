import os

import pytest
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.test import Client
from wagtail.models import Locale, Page

from cms.models import ArticleIndexPage, ArticlePage, valider_youtube


@pytest.mark.django_db
def test_health_ok():
    r = Client().get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}


def test_health_refuse_les_ecritures():
    assert Client().post("/health").status_code == 405


@pytest.mark.django_db
def test_migrate_est_idempotent():
    call_command("migrate", "--noinput", verbosity=0)
    call_command("migrate", "--noinput", verbosity=0)
    call_command("makemigrations", "--check", "--dry-run", verbosity=0)


@pytest.mark.django_db
def test_trois_langues_et_francais_source():
    assert Locale.get_default().language_code == "fr"
    from django.conf import settings

    assert [c for c, _ in settings.WAGTAIL_CONTENT_LANGUAGES] == ["fr", "en", "pt"]


@pytest.mark.django_db
def test_article_sous_son_index():
    racine = Page.get_first_root_node()
    index = racine.add_child(instance=ArticleIndexPage(title="Articles", slug="articles"))
    article = index.add_child(
        instance=ArticlePage(title="Bienvenue", slug="bienvenue", resume="r", categorie="nouveaute")
    )
    assert article.get_parent().specific == index
    # Un article ne peut pas avoir d'enfant, ni se placer ailleurs que sous l'index.
    assert ArticlePage.allowed_subpage_models() == []
    assert ArticlePage.allowed_parent_page_models() == [ArticleIndexPage]


@pytest.mark.parametrize(
    "url",
    ["https://www.youtube.com/watch?v=abc", "https://youtu.be/abc", "https://www.youtube-nocookie.com/embed/abc"],
)
def test_youtube_accepte(url):
    valider_youtube(url)


@pytest.mark.parametrize(
    "url",
    ["http://www.youtube.com/watch?v=abc", "https://youtube.evil.com/x", "https://evil.com/youtube.com", "javascript:alert(1)"],
)
def test_youtube_refuse(url):
    with pytest.raises(ValidationError):
        valider_youtube(url)


def test_pas_de_svg_ni_documents_exotiques():
    from django.conf import settings

    assert "svg" not in settings.WAGTAILIMAGES_EXTENSIONS
    assert settings.WAGTAILDOCS_EXTENSIONS == ["pdf", "mp4"]


@pytest.mark.skipif(not os.environ.get("CMS_AZURITE_CONNECTION_STRING"), reason="Azurite absent")
def test_stockage_azure_aller_retour_sur_azurite(settings):
    from azure.storage.blob import BlobServiceClient
    from django.core.files.base import ContentFile
    from storages.backends.azure_storage import AzureStorage

    cs = os.environ["CMS_AZURITE_CONNECTION_STRING"]
    BlobServiceClient.from_connection_string(cs).create_container("cms-test") if "cms-test" not in [
        c.name for c in BlobServiceClient.from_connection_string(cs).list_containers()
    ] else None
    stockage = AzureStorage(connection_string=cs, azure_container="cms-test", overwrite_files=False)
    nom = stockage.save("essai.txt", ContentFile(b"bonjour"))
    try:
        assert stockage.exists(nom)
        assert stockage.open(nom).read() == b"bonjour"
    finally:
        stockage.delete(nom)
    assert not stockage.exists(nom)
