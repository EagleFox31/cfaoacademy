"""Envois : EXIF retire, contenu verifie, nom d'origine jamais stocke."""
import io
import re

import pytest
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from wagtail.documents import get_document_model
from wagtail.documents.forms import get_document_form
from wagtail.images import get_image_model
from wagtail.images.forms import get_image_form

from cms import medias

NOM_ALEATOIRE = re.compile(r"^[0-9a-f]{32}\.[a-z0-9]+$")
MP4 = b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 64


def _jpeg_avec_gps():
    img = Image.new("RGB", (40, 20), "red")
    exif = Image.Exif()
    exif[0x010F] = "Fabricant-Secret"  # Make
    exif[0x0112] = 6  # Orientation : rotation de 90 degres
    exif[0x8825] = {2: (4.0, 3.0, 0.0)}  # GPSInfo
    sortie = io.BytesIO()
    img.save(sortie, format="JPEG", exif=exif)
    return sortie.getvalue()


def test_nom_aleatoire_ne_garde_que_l_extension():
    nom = medias.nom_aleatoire("Photo de Paul à Douala.JPG")
    assert NOM_ALEATOIRE.match(nom) and nom.endswith(".jpg") and "Paul" not in nom
    assert medias.nom_aleatoire("a.jpg") != medias.nom_aleatoire("a.jpg")


def test_exif_et_gps_retires_orientation_appliquee():
    propre = medias.sans_metadonnees(io.BytesIO(_jpeg_avec_gps()), "x.jpg")
    with Image.open(io.BytesIO(propre.read())) as img:
        assert not img.getexif() and "exif" not in img.info
        assert img.size == (20, 40)  # l'orientation a ete appliquee avant le retrait


def test_png_reecrit_sans_metadonnees():
    sortie = io.BytesIO()
    from PIL import PngImagePlugin
    info = PngImagePlugin.PngInfo()
    info.add_text("Author", "Secret")
    Image.new("RGB", (4, 4)).save(sortie, format="PNG", pnginfo=info)
    with Image.open(io.BytesIO(medias.sans_metadonnees(sortie, "x.png").read())) as img:
        assert "Author" not in img.info


@pytest.mark.parametrize("nom,contenu", [("a.pdf", b"%PDF-1.7\n..."), ("v.mp4", MP4)])
def test_document_au_bon_contenu_accepte(nom, contenu):
    medias.verifier_document(io.BytesIO(contenu), nom)


@pytest.mark.parametrize("nom,contenu", [
    ("a.pdf", b"<html><script>alert(1)</script>"),
    ("v.mp4", b"%PDF-1.7"),
    ("v.mp4", b"MZ\x90\x00 executable"),
    ("a.exe", b"%PDF-1.7"),
])
def test_document_deguise_refuse(nom, contenu):
    with pytest.raises(ValidationError):
        medias.verifier_document(io.BytesIO(contenu), nom)


@pytest.mark.django_db
def test_formulaire_image_de_l_admin_stocke_sans_exif_sous_nom_aleatoire():
    Formulaire = get_image_form(get_image_model())
    assert issubclass(Formulaire, medias.FormulaireImage)
    f = SimpleUploadedFile("Paul-Douala.jpg", _jpeg_avec_gps(), content_type="image/jpeg")
    form = Formulaire(data={"title": "Atelier"}, files={"file": f})
    assert form.is_valid(), form.errors
    image = form.save()
    assert NOM_ALEATOIRE.match(image.file.name.rsplit("/", 1)[-1])
    with image.file.open() as fh, Image.open(fh) as img:
        assert not img.getexif()
    assert (image.width, image.height) == (20, 40)


@pytest.mark.django_db
def test_formulaire_document_refuse_un_faux_mp4_et_renomme_un_vrai():
    Formulaire = get_document_form(get_document_model())
    assert issubclass(Formulaire, medias.FormulaireDocument)
    faux = Formulaire(data={"title": "x"}, files={"file": SimpleUploadedFile("x.mp4", b"<html>")})
    assert not faux.is_valid() and "file" in faux.errors
    vrai = Formulaire(data={"title": "Film"}, files={"file": SimpleUploadedFile("Film secret.mp4", MP4)})
    assert vrai.is_valid(), vrai.errors
    doc = vrai.save()
    assert NOM_ALEATOIRE.match(doc.file.name.rsplit("/", 1)[-1])
