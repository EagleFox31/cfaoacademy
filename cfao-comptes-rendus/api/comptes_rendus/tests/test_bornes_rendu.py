"""Les demandes de rendu sont bornees avant tout passage par LibreOffice."""
import pytest

from comptes_rendus import views


@pytest.fixture
def sans_rendu(monkeypatch):
    appels = []
    monkeypatch.setattr(views, "document", lambda *a, **k: appels.append(a) or 1 / 0)
    monkeypatch.setattr(views, "rapport", lambda *a, **k: appels.append(a) or 1 / 0)
    monkeypatch.setattr(views, "fiches_en_lot", lambda *a, **k: appels.append(a) or 1 / 0)
    return appels


@pytest.mark.parametrize("champ, valeur", [
    ("nbJours", views.JOURS_MAX + 1), ("nbJours", -1), ("nbJours", "beaucoup"),
    ("nbParticipants", views.PARTICIPANTS_MAX + 1), ("nbParticipants", [3]),
])
def test_document_refuse_un_nombre_hors_bornes(client, sans_rendu, champ, valeur):
    r = client().post("/apercu/document", {"parties": ["deroule"], champ: valeur}, format="json")
    assert r.status_code == 400
    assert sans_rendu == []


def test_document_accepte_les_bornes(client, sans_rendu):
    client().post("/apercu/document", {"parties": ["deroule"], "nbJours": views.JOURS_MAX,
                                       "nbParticipants": views.PARTICIPANTS_MAX}, format="json")
    assert sans_rendu[0][2:4] == (views.JOURS_MAX, views.PARTICIPANTS_MAX)


@pytest.mark.parametrize("url", ["/apercu/rapport", "/apercu/rapports"])
def test_trop_de_pages_est_refuse(client, sans_rendu, url):
    pages = [{"diapo": 9}] * (views.PAGES_MAX + 1)
    r = client().post(url, {"pages": pages}, format="json")
    assert r.status_code == 400
    assert sans_rendu == []


def test_trop_de_pages_dans_les_lots_est_refuse(client, sans_rendu):
    par_lot = views.PAGES_MAX // 2 + 1
    lots = [{"nom": f"T{i}", "pages": [{"diapo": 9}] * par_lot} for i in range(2)]
    r = client().post("/apercu/rapports", {"lots": lots}, format="json")
    assert r.status_code == 400
    assert sans_rendu == []
