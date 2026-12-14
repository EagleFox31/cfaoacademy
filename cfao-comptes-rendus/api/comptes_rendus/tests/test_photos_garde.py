"""La reception d'une photo : formats acceptes et taille verifiee avant decodage."""
import io

import pytest
from PIL import Image

import photos


def _image(format_, taille=(40, 30)):
    tampon = io.BytesIO()
    Image.new("RGB", taille, (200, 80, 20)).save(tampon, format_)
    return tampon.getvalue()


@pytest.mark.parametrize("format_", ["JPEG", "PNG", "WEBP"])
def test_les_formats_de_photo_sont_acceptes(format_):
    assert photos.enregistrer(_image(format_), None)["largeur"] == 40


def test_un_format_hors_liste_est_refuse():
    with pytest.raises(Exception):
        photos.enregistrer(_image("PPM"), None)


def test_une_image_trop_grande_est_refusee_avant_decodage(monkeypatch):
    monkeypatch.setattr(photos, "PIXELS_MAX", 40 * 30 - 1)
    with pytest.raises(ValueError):
        photos.enregistrer(_image("PNG"), None)
