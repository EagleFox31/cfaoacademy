"""Fiches individuelles en lot (D9) : un PowerPoint par stagiaire dans un .zip.

LibreOffice et la composition sont remplaces : on verifie le decoupage,
les noms dans l'archive et le parcours de la tache.
"""
import zipfile

import service
from comptes_rendus import views


def test_nom_de_fiche_retire_les_caracteres_interdits():
    assert service.nom_de_fiche('T01_DUPONT/Jean:*') == "T01_DUPONT-Jean-"
    assert service.nom_de_fiche("  ") == "fiche"
    assert service.nom_de_fiche(None) == "fiche"


def test_chaque_stagiaire_a_son_powerpoint_numerote_depuis_un(tmp_path, monkeypatch):
    vus = {}

    def remplir(pages, rempli, numeros=None):
        vus["numeros"] = numeros
        return [f"c{i}" for i in range(len(pages))]

    def composer(_rempli, sortie, copies):
        open(sortie, "w").write(",".join(copies))

    monkeypatch.setattr(service, "_pages_remplies", remplir)
    monkeypatch.setattr(service, "composer", composer)
    monkeypatch.setattr(service, "_fichier_rapport", lambda ext: tmp_path / f"lot.{ext}")
    lots = [{"nom": "T01_DUPONT_Jean", "pages": [{"diapo": 9}, {"diapo": 10}]},
            {"nom": "T01_VIDE", "pages": []},
            {"nom": "T01_dupont_jean", "pages": [{"diapo": 9}]}]
    chemin = service.fiches_en_lot(lots)
    assert vus["numeros"] == [1, 2, 1]
    with zipfile.ZipFile(chemin) as z:
        assert z.namelist() == ["T01_DUPONT_Jean.pptx", "T01_dupont_jean (2).pptx"]
        assert z.read("T01_DUPONT_Jean.pptx") == b"c0,c1"
        assert z.read("T01_dupont_jean (2).pptx") == b"c2"


def test_la_vue_lance_les_fiches_en_zip(tmp_path, monkeypatch, client):
    fichier = tmp_path / "f.zip"
    fichier.write_bytes(b"PK-lot")
    recus = []
    monkeypatch.setattr(views, "fiches_en_lot", lambda lots: recus.append(lots) or fichier)
    c = client()
    r = c.post("/apercu/rapports", {"lots": [
        {"nom": "T01_DUPONT_Jean", "pages": [{"diapo": 9, "valeurs": {}}]},
        {"nom": "sans page", "pages": []}, "pas un lot"]}, format="json")
    assert r.status_code == 202
    ident = r.json()["id"]
    assert c.get(f"/apercu/rapports/{ident}").json() == {"etat": "pret"}
    assert [l["nom"] for l in recus[0]] == ["T01_DUPONT_Jean"]
    f = c.get(f"/apercu/rapports/{ident}/fichier", {"nom": "Fiches individuelles"})
    assert f.status_code == 200
    assert f["Content-Disposition"] == 'attachment; filename="Fiches individuelles.zip"'


def test_refuse_des_lots_vides(client):
    c = client()
    assert c.post("/apercu/rapports", {"lots": []}, format="json").status_code == 400
    assert c.post("/apercu/rapports", {"lots": "x"}, format="json").status_code == 400


def test_refuse_plus_de_lots_que_le_plafond(client):
    lots = [{"nom": f"F{i}", "pages": []} for i in range(views.LOTS_MAX + 1)]
    r = client().post("/apercu/rapports", {"lots": lots}, format="json")
    assert r.status_code == 400 and str(views.LOTS_MAX) in r.content.decode()
