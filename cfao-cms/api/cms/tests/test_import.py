"""Lot 4 : import des articles du front, idempotent, EXIF retire, noms aleatoires."""
import io
import json

import pytest
from django.core.management import CommandError, call_command
from django.test import Client
from PIL import Image
from wagtail.documents import get_document_model
from wagtail.images import get_image_model

from cms.models import ArticlePage
from cms.tests.test_medias import MP4, NOM_ALEATOIRE, _jpeg_avec_gps

pytestmark = pytest.mark.django_db


@pytest.fixture
def front(tmp_path):
    public = tmp_path / "public"
    (public / "assets" / "videos_articles").mkdir(parents=True)
    (public / "assets" / "images_articles").mkdir(parents=True)
    (public / "assets" / "videos_articles" / "FORMATION G3 FINAL.mp4").write_bytes(MP4)
    (public / "assets" / "images_articles" / "g3.jpg").write_bytes(_jpeg_avec_gps())
    donnees = tmp_path / "articles"
    donnees.mkdir()
    (donnees / "article-012.json").write_text(json.dumps({
        "id": "toyota-g3", "cat": "Formation", "date": "2026-07-08", "brand": "TOYOTA", "tone": "t1",
        "titre": "Toyota G3 à Douala", "resume": "Niveau G3.", "contenu": "Un <b>premier</b>.\n\nL'atelier & co.",
        "cover": "/assets/images_articles/g3.jpg", "cast": [{"name": "Formateur"}],
        "videos": {"count": 1, "urls": ["/assets/videos_articles/FORMATION%20G3%20FINAL.mp4"]},
    }), "utf-8")
    (donnees / "article-001.json").write_text(json.dumps({
        "id": "yt", "cat": "Certification", "date": "2026-01-15", "brand": None, "tone": "t3",
        "titre": "Vidéo YouTube", "resume": "r", "contenu": "Texte.",
        "videos": {"count": 1, "urls": ["https://www.youtube.com/watch?v=iatwBhScLTU"]},
    }), "utf-8")
    return donnees, public


def _importer(front, *ids, publier=True):
    donnees, public = front
    sortie = io.StringIO()
    call_command("importer_articles", str(donnees), *ids, public=str(public), publier=publier, stdout=sortie)
    return sortie.getvalue()


def test_import_publie_au_format_du_front(front):
    _importer(front, "toyota-g3", "yt")
    a = Client().get("/api/v1/cms/articles/toyota-g3").json()
    assert (a["cat"], a["brand"], a["tone"], a["date"]) == ("Formation", "TOYOTA", "t1", "2026-07-08")
    # Texte brut : balises du JSON jamais interpretees, apostrophe et esperluette intactes.
    assert a["contenu"] == "Un <b>premier</b>.\n\nL'atelier & co."
    corps_html = next(b["html"] for b in a["corps"] if b["type"] == "paragraphe")
    assert "<b>" not in corps_html and "&lt;b&gt;" in corps_html
    assert a["videos"]["count"] == 1 and NOM_ALEATOIRE.match(a["videos"]["urls"][0].rsplit("/", 1)[-1])
    assert "FORMATION" not in json.dumps(a) and "g3.jpg" not in json.dumps(a)
    yt = Client().get("/api/v1/cms/articles/yt").json()
    assert yt["videos"]["urls"] == ["https://www.youtube.com/watch?v=iatwBhScLTU"] and yt["cat"] == "Certification"


def test_import_retire_l_exif_de_la_couverture(front):
    _importer(front, "toyota-g3")
    image = get_image_model().objects.get()
    with image.file.open() as fh, Image.open(fh) as img:
        assert not img.getexif()


def test_import_idempotent_ne_touche_pas_l_existant(front):
    _importer(front, "toyota-g3")
    page = ArticlePage.objects.get(slug="toyota-g3")
    page.title = "Modifié dans l'admin"
    page.save_revision().publish()
    assert "deja present" in _importer(front, "toyota-g3")
    assert ArticlePage.objects.get(slug="toyota-g3").title == "Modifié dans l'admin"
    assert get_document_model().objects.count() == 1 and ArticlePage.objects.count() == 1


def test_import_en_brouillon_reste_invisible(front):
    _importer(front, "toyota-g3", publier=False)
    assert Client().get("/api/v1/cms/articles").json()["count"] == 0


def test_import_refuse_un_id_inconnu_et_un_chemin_hors_du_dossier(front, tmp_path):
    with pytest.raises(CommandError):
        _importer(front, "inconnu")
    donnees, _ = front
    (donnees / "article-099.json").write_text(json.dumps({
        "id": "evasion", "cat": "Formation", "titre": "x", "resume": "r", "contenu": "c",
        "cover": "/../../etc/passwd"}), "utf-8")
    with pytest.raises(CommandError):
        _importer(front, "evasion")
    assert not ArticlePage.objects.filter(slug="evasion").exists()
