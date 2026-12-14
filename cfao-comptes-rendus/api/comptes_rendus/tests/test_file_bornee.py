"""La file des rapports en tache de fond est bornee (revue securite, I5)."""
import time

from comptes_rendus import taches, views
from comptes_rendus.models import TacheRapport

PAGE = {"pages": [{"diapo": 1, "valeurs": {}}]}


def _en_cours(owner, n, age=0):
    for i in range(n):
        TacheRapport.objects.create(id=f"{owner}-{age}-{i}".ljust(32, "x")[:32], owner=owner,
                                    format="pptx", etat="en_cours", debut=time.time() - age)


def _rapport(tmp_path, monkeypatch):
    fichier = tmp_path / "r.pptx"
    fichier.write_bytes(b"PK")
    monkeypatch.setattr(views, "rapport", lambda pages, format_: fichier)


def test_deux_rapports_en_cours_par_compte_au_plus(tmp_path, monkeypatch, client):
    _rapport(tmp_path, monkeypatch)
    _en_cours("f-demo", taches.PAR_UTILISATEUR)
    r = client().post("/apercu/rapports", PAGE, format="json")
    assert r.status_code == 429
    assert "en cours" in r.json()["erreur"]
    # un autre formateur n'est pas bloque
    assert client("f-autre").post("/apercu/rapports", PAGE, format="json").status_code == 202


def test_les_fiches_et_le_classeur_passent_par_la_meme_borne(client):
    _en_cours("f-demo", taches.PAR_UTILISATEUR)
    r = client().post("/apercu/rapports", {"lots": [{"nom": "a", "pages": [{"diapo": 1}]}]},
                      format="json")
    assert r.status_code == 429


def test_plafond_global(tmp_path, monkeypatch, client):
    _rapport(tmp_path, monkeypatch)
    for i in range(taches.EN_COURS_MAX):
        _en_cours(f"f-{i}", 1)
    assert client("f-nouveau").post("/apercu/rapports", PAGE, format="json").status_code == 429
    assert TacheRapport.objects.filter(owner="f-nouveau").count() == 0


def test_une_tache_perimee_ne_compte_plus(tmp_path, monkeypatch, client):
    _rapport(tmp_path, monkeypatch)
    _en_cours("f-demo", taches.PAR_UTILISATEUR, age=taches.DUREE_TACHE + 60)
    assert client().post("/apercu/rapports", PAGE, format="json").status_code == 202


def test_une_tache_terminee_libere_la_place(tmp_path, monkeypatch, client):
    _rapport(tmp_path, monkeypatch)
    c = client()
    for _ in range(taches.PAR_UTILISATEUR + 1):  # synchrones : chacune finit aussitot
        assert c.post("/apercu/rapports", PAGE, format="json").status_code == 202
