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
        photos.enregistrer(_image("JPEG"), None)


def test_hors_jpeg_le_plafond_est_plus_bas(monkeypatch):
    """Revue P2-2 : un PNG se decode en entier, le JPEG deja reduit."""
    monkeypatch.setattr(photos, "PIXELS_MAX_AUTRES", 40 * 30 - 1)
    assert photos.enregistrer(_image("JPEG"), None)["largeur"] == 40
    with pytest.raises(ValueError):
        photos.enregistrer(_image("PNG"), None)


def test_le_jpeg_se_decode_reduit_et_tourne_selon_l_exif():
    exif = Image.Exif()
    exif[0x0112] = 6  # a tourner de 90 degres
    tampon = io.BytesIO()
    Image.new("RGB", (4000, 2000), (200, 80, 20)).save(tampon, "JPEG", exif=exif.tobytes())
    sortie = photos.enregistrer(tampon.getvalue(), None)
    assert (sortie["largeur"], sortie["hauteur"]) == (800, 1600)


def test_une_image_a_palette_est_acceptee():
    tampon = io.BytesIO()
    Image.new("P", (3200, 100)).save(tampon, "PNG")
    assert photos.enregistrer(tampon.getvalue(), None)["largeur"] == 1600


def test_trop_de_decodages_en_cours_rend_occupe(monkeypatch):
    import threading
    file = threading.BoundedSemaphore(1)
    file.acquire()
    monkeypatch.setattr(photos, "DECODAGES", file)
    monkeypatch.setattr(photos, "ATTENTE_DECODAGE", 0.01)
    with pytest.raises(photos.Occupe):
        photos.enregistrer(_image("JPEG"), None)
    file.release()
    assert photos.enregistrer(_image("JPEG"), None)["largeur"] == 40


def test_une_image_lourde_attend_la_place_des_lourdes(monkeypatch):
    import threading
    lourds = threading.BoundedSemaphore(1)
    lourds.acquire()
    monkeypatch.setattr(photos, "LOURDS", lourds)
    monkeypatch.setattr(photos, "PIXELS_LOURD", 10)
    monkeypatch.setattr(photos, "ATTENTE_DECODAGE", 0.01)
    with pytest.raises(photos.Occupe):
        photos.enregistrer(_image("PNG"), None)
    # un JPEG non progressif se decode reduit : il ne prend pas cette place
    assert photos.enregistrer(_image("JPEG"), None)["largeur"] == 40
    lourds.release()
