"""Limitation de debit des rendus et de la connexion (revue securite, I1)."""
import pytest

from comptes_rendus import limites, views


@pytest.fixture
def debits(monkeypatch):
    monkeypatch.setattr(limites.SimpleRateThrottle, "THROTTLE_RATES",
                        {"apercu": "3/min", "rendu": "2/min", "photo": "2/min", "connexion": "2/min"})


def test_le_rendu_est_borne_par_compte(tmp_path, monkeypatch, client, debits):
    fichier = tmp_path / "r.pptx"
    fichier.write_bytes(b"PK")
    monkeypatch.setattr(views, "rapport", lambda pages, format_: fichier)
    c = client()
    corps = {"pages": [{"diapo": 1, "valeurs": {}}]}
    assert [c.post("/apercu/rapports", corps, format="json").status_code for _ in range(3)] == [202, 202, 429]
    r = c.post("/apercu/rapport", corps, format="json")
    assert r.status_code == 429
    assert r.json()["erreur"].startswith("trop de demandes, réessayez dans ")
    # le compteur est propre a chaque compte
    assert client("f-autre").post("/apercu/rapports", corps, format="json").status_code == 202


def test_l_apercu_a_son_propre_compteur(tmp_path, monkeypatch, client, debits):
    image = tmp_path / "p.png"
    image.write_bytes(b"png")
    monkeypatch.setattr(views, "image_de", lambda *a: image)
    c = client()
    codes = [c.post("/apercu/page", {"diapo": 1}, format="json").status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]


def test_la_connexion_est_bornee_par_ip(anonyme, debits):
    codes = [anonyme.post("/cr-donnees/connexion", {"identifiant": "x", "mot_de_passe": "y"},
                          format="json").status_code for _ in range(3)]
    assert codes[-1] == 429 and 429 not in codes[:2]


def test_l_ip_est_celle_ajoutee_par_la_passerelle(anonyme, debits):
    """Un X-Forwarded-For forge ne change pas de compteur : seule compte la
    derniere entree, ajoutee par nginx."""
    codes = [anonyme.post("/cr-donnees/connexion", {"identifiant": "x", "mot_de_passe": "y"}, format="json",
                          HTTP_X_FORWARDED_FOR=f"10.0.0.{i}, 192.168.1.5").status_code for i in range(3)]
    assert codes[-1] == 429


def test_l_envoi_de_photos_est_borne_par_compte(client, debits):
    """Revue P2-2 : chaque photo est decodee, le debit est borne."""
    import io
    from PIL import Image
    tampon = io.BytesIO()
    Image.new("RGB", (20, 10)).save(tampon, "JPEG")
    c = client()
    envoyer = lambda cl: cl.post("/apercu/photo", tampon.getvalue(), content_type="image/jpeg").status_code
    assert [envoyer(c) for _ in range(3)] == [200, 200, 429]
    assert envoyer(client("f-autre")) == 200


def test_une_photo_quand_le_service_est_occupe_rend_503(client, monkeypatch):
    import photos

    def occupe(*a):
        raise photos.Occupe()
    monkeypatch.setattr(photos, "enregistrer", occupe)
    r = client().post("/apercu/photo", b"x", content_type="image/jpeg")
    assert r.status_code == 503
