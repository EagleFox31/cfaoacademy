"""Le menage des photos : n'efface que ce que plus rien ne cite, apres le delai de grace."""
import os
import time
from datetime import timedelta
from io import StringIO

import pytest
from django.core.management import call_command
from django.utils import timezone

import photos
from comptes_rendus.models import Brouillon, HistoriqueCompteRendu, Photo, Presence

from test_appel_correction import deposer, s2602, valide  # noqa: F401 — fixtures

pytestmark = pytest.mark.django_db

VIEUX = time.time() - 40 * 86400


def fichier(ident, age=VIEUX, suffixe=".jpg"):
    photos.PERMANENT.mkdir(parents=True, exist_ok=True)
    chemin = photos.PERMANENT / f"{ident}{suffixe}"
    chemin.write_bytes(b"x" * 10)
    os.utime(chemin, (age, age))
    return chemin


def ligne(ident, owner="f-a", jours=40):
    p = Photo.objects.create(owner=owner, ident=ident)
    Photo.objects.filter(pk=p.pk).update(cree_le=timezone.now() - timedelta(days=jours))


def menage(*args):
    sortie = StringIO()
    call_command("menage_photos", *args, stdout=sortie)
    return sortie.getvalue()


def test_l_essai_n_efface_rien():
    f = fichier("a" * 16)
    ligne("a" * 16)
    assert "[essai] lignes : 1, fichiers : 1" in menage()
    assert f.exists() and Photo.objects.count() == 1


def test_une_photo_orpheline_et_ancienne_est_effacee():
    f, t = fichier("a" * 16), fichier("b" * 16, suffixe=".tmp")
    ligne("a" * 16)
    assert "lignes : 1, fichiers : 2" in menage("--appliquer")
    assert not f.exists() and not t.exists() and not Photo.objects.exists()


def test_une_photo_citee_par_un_brouillon_ou_l_historique_reste():
    cites = [fichier("a" * 16), fichier("b" * 16)]
    ligne("a" * 16)
    b = Brouillon.objects.create(owner="f-a", ident="cr", modifie_le="2099-01-01",
                                 contenu={"photos": {"j1": [{"ref": "a" * 16, "legende": "x"}]}})
    HistoriqueCompteRendu.objects.create(brouillon=b, ident="cr", revision=1, auteur="f-a",
                                         changements=[{"rubrique": "p", "avant": "b" * 16, "apres": None}])
    assert "lignes : 0, fichiers : 0" in menage("--appliquer")
    assert all(f.exists() for f in cites) and Photo.objects.count() == 1


def test_le_delai_de_grace_protege_l_envoi_recent():
    f = fichier("a" * 16, age=time.time())
    ligne("a" * 16, jours=1)
    assert "lignes : 0, fichiers : 0" in menage("--appliquer")
    assert f.exists()


def test_une_ligne_recente_d_un_autre_formateur_garde_l_image():
    f = fichier("a" * 16)
    ligne("a" * 16, owner="f-a")
    ligne("a" * 16, owner="f-b", jours=1)
    assert "lignes : 1, fichiers : 0" in menage("--appliquer")
    assert f.exists() and list(Photo.objects.values_list("owner", flat=True)) == ["f-b"]


def test_un_justificatif_d_appel_reste(client, pdp_fidele, s2602, valide):  # noqa: F811
    assert deposer(client("f-a"), s2602, valide["KONE"]).status_code == 200
    ident = Presence.objects.exclude(justificatif="").get().justificatif
    chemin = photos.PERMANENT / f"{ident}.jpg"
    os.utime(chemin, (VIEUX, VIEUX))
    menage("--appliquer")
    assert chemin.exists()


def test_les_fichiers_etrangers_ne_sont_pas_touches():
    autre = fichier("pas-une-photo")
    menage("--appliquer")
    assert autre.exists()


def test_un_delai_nul_est_refuse():
    from django.core.management.base import CommandError
    with pytest.raises(CommandError):
        menage("--jours", "0")


def _jpeg():
    from io import BytesIO
    from PIL import Image
    tampon = BytesIO()
    Image.new("RGB", (20, 10), (1, 2, 3)).save(tampon, "JPEG")
    return tampon.getvalue()


def test_une_photo_renvoyee_repart_pour_un_delai_de_grace(client):
    """Revue P2-3 : le renvoi d'une image identique rafraichit la ligne et le fichier."""
    c = client("f-a")
    ident = c.post("/apercu/photo", _jpeg(), content_type="image/jpeg").json()["id"]
    chemin = photos.PERMANENT / f"{ident}.jpg"
    Photo.objects.filter(ident=ident).update(cree_le=timezone.now() - timedelta(days=40))
    os.utime(chemin, (VIEUX, VIEUX))
    assert c.post("/apercu/photo", _jpeg(), content_type="image/jpeg").json()["id"] == ident
    assert "lignes : 0, fichiers : 0" in menage("--appliquer")
    assert chemin.exists() and Photo.objects.filter(ident=ident).exists()


def test_un_brouillon_enregistre_pendant_le_menage_garde_la_photo(monkeypatch):
    """Revue P2-3 : la relecture avant d'effacer voit aussi brouillons et historique."""
    from comptes_rendus.management.commands import menage_photos
    f, g = fichier("a" * 16), fichier("b" * 16)
    vrai = menage_photos.references

    def puis_enregistre():
        cites = vrai()
        b = Brouillon.objects.create(owner="f-a", ident="cr", modifie_le="2099-01-01",
                                     contenu={"photos": {"j1": [{"ref": "a" * 16}]}})
        HistoriqueCompteRendu.objects.create(brouillon=b, ident="cr", revision=1, auteur="f-a",
                                             changements=[{"avant": "b" * 16}])
        return cites
    monkeypatch.setattr(menage_photos, "references", puis_enregistre)
    menage("--appliquer")
    assert f.exists() and g.exists()
