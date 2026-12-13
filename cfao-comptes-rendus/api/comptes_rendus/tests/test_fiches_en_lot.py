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


def test_rapport_et_classeur_dans_un_seul_zip(tmp_path, monkeypatch):
    pptx = tmp_path / "r.pptx"
    pptx.write_bytes(b"pptx")
    monkeypatch.setattr(service, "rapport", lambda pages, format_: pptx)
    monkeypatch.setattr(service, "_fichier_rapport", lambda ext: tmp_path / f"tout.{ext}")
    chemin = service.rapport_et_classeur([{"diapo": 1}], "Compte rendu X", b"PK\x03\x04xl", "Evaluation X")
    with zipfile.ZipFile(chemin) as z:
        assert z.namelist() == ["Compte rendu X.pptx", "Evaluation X.xlsx"]
        assert z.read("Evaluation X.xlsx") == b"PK\x03\x04xl"
    assert not pptx.exists()


def test_la_vue_lance_le_rapport_avec_sa_fiche_excel(tmp_path, monkeypatch, client):
    import base64
    fichier = tmp_path / "t.zip"
    fichier.write_bytes(b"PK-tout")
    recus = []
    monkeypatch.setattr(views, "rapport_et_classeur",
                        lambda pages, nom, classeur, nom_classeur: recus.append((nom, classeur, nom_classeur)) or fichier)
    c = client()
    contenu = base64.b64encode(b"PK\x03\x04xl").decode()
    r = c.post("/apercu/rapports", {"pages": [{"diapo": 1, "valeurs": {}}], "nom": "CR a/b",
                                    "classeur": {"nom": "Eval:1.xlsx", "contenu": contenu}}, format="json")
    assert r.status_code == 202
    ident = r.json()["id"]
    assert c.get(f"/apercu/rapports/{ident}").json() == {"etat": "pret"}
    assert recus == [("CR a-b", b"PK\x03\x04xl", "Eval-1")]
    f = c.get(f"/apercu/rapports/{ident}/fichier", {"nom": "CR a-b"})
    assert f["Content-Disposition"] == 'attachment; filename="CR a-b.zip"'


def test_refuse_une_fiche_excel_illisible(client):
    import base64
    page = [{"diapo": 1, "valeurs": {}}]
    for classeur in ("x", {"contenu": "pas du base64!"}, {"contenu": base64.b64encode(b"MZ...").decode()},
                     {"contenu": 12}):
        r = client().post("/apercu/rapports", {"pages": page, "classeur": classeur}, format="json")
        assert r.status_code == 400, classeur


def test_refuse_une_fiche_excel_trop_lourde(client, monkeypatch):
    import base64
    monkeypatch.setattr(views, "CLASSEUR_MAX", 8)
    contenu = base64.b64encode(b"PK\x03\x04" + b"0" * 10).decode()
    r = client().post("/apercu/rapports", {"pages": [{"diapo": 1, "valeurs": {}}],
                                           "classeur": {"contenu": contenu}}, format="json")
    assert r.status_code == 400
    assert r.json()["erreur"] == "fiche Excel trop lourde : 5 Mo au plus"


def test_une_fiche_trop_lourde_est_refusee_avant_d_etre_decodee(client, monkeypatch):
    monkeypatch.setattr(views, "CLASSEUR_MAX_BASE64", 8)
    decode = []
    monkeypatch.setattr(views.base64, "b64decode", lambda *a, **k: decode.append(a) or b"")
    r = client().post("/apercu/rapports", {"pages": [{"diapo": 1, "valeurs": {}}],
                                           "classeur": {"contenu": "A" * 12}}, format="json")
    assert r.status_code == 400 and "trop lourde" in r.json()["erreur"]
    assert decode == []


def test_la_limite_base64_correspond_a_5_mo_decodes():
    import base64
    assert len(base64.b64encode(b"0" * views.CLASSEUR_MAX)) == views.CLASSEUR_MAX_BASE64


def test_une_fiche_nommee_rapport_devient_evaluation(tmp_path, monkeypatch, client):
    import base64
    fichier = tmp_path / "t.zip"
    fichier.write_bytes(b"PK-tout")
    recus = []
    monkeypatch.setattr(views, "rapport_et_classeur",
                        lambda pages, nom, classeur, nom_classeur: recus.append(nom_classeur) or fichier)
    contenu = base64.b64encode(b"PK\x03\x04xl").decode()
    r = client().post("/apercu/rapports", {"pages": [{"diapo": 1, "valeurs": {}}],
                                           "classeur": {"nom": "", "contenu": contenu}}, format="json")
    assert r.status_code == 202
    client().get(f"/apercu/rapports/{r.json()['id']}")
    assert recus == ["Évaluation"]
