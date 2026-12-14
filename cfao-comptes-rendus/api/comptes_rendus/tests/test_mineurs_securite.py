"""Corrections mineures de la revue securite (m1, m5, m7, m8)."""
import pytest
from django.core.management import CommandError, call_command

from core.auth import comptes


def test_la_sante_ne_revele_que_l_etat(anonyme):
    assert set(anonyme.get("/apercu/sante").json()) == {"pret"}


@pytest.mark.django_db
def test_mot_de_passe_de_douze_caracteres_au_moins():
    with pytest.raises(ValueError, match="12 caractères"):
        comptes.changer_mot_de_passe("formateur.demo", "court-11car")


@pytest.mark.django_db
def test_la_commande_saisit_sans_echo_et_confirme(monkeypatch):
    saisies = iter(["un-mot-de-passe-sur", "autre-chose-encore"])
    monkeypatch.setattr("getpass.getpass", lambda invite="": next(saisies))
    with pytest.raises(CommandError, match="different"):
        call_command("mot_de_passe", "formateur.demo", "--saisir")


@pytest.mark.django_db
def test_la_commande_tire_un_mot_de_passe_assez_long(capsys):
    call_command("mot_de_passe", "formateur.demo")
    assert len(capsys.readouterr().out.rsplit(": ", 1)[1].strip()) >= comptes.LONGUEUR_MIN


@pytest.mark.django_db
def test_un_autre_compte_ne_prolonge_pas_l_onglet_d_un_collegue():
    from comptes_rendus import stockage
    t = "2026-01-01T00:0{}:00.000Z"
    stockage.ecrire("f-demo", "b1", {"v": 1, "ecrivain": "a", "ecrivainCompte": "f-demo", "modifieLe": t.format(0)})
    stockage.ecrire("f-demo", "b1", {"v": 2, "revision": 1, "ecrivain": "a", "ecrivainCompte": "f-demo",
                                     "modifieLe": t.format(1)})
    garde, etat = stockage.ecrire("f-demo", "b1", {"v": 9, "revision": 1, "ecrivain": "a",
                                                   "ecrivainCompte": "f-autre", "modifieLe": t.format(2)})
    assert etat == stockage.CONFLIT and garde["v"] == 2



def test_un_classeur_qui_gonfle_a_la_decompression_est_refuse(monkeypatch):
    import io
    import zipfile
    from comptes_rendus import import_referentiel as imp
    monkeypatch.setattr(imp, "TAILLE_DECOMPRESSEE_MAX", 1024 * 1024)
    brut = io.BytesIO()
    with zipfile.ZipFile(brut, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("xl/bombe.xml", b"0" * (2 * 1024 * 1024))
    assert len(brut.getvalue()) < 50_000
    brut.seek(0)
    with pytest.raises(imp.FichierInvalide, match="trop volumineux"):
        imp.lire(brut)


def test_openpyxl_lit_le_xml_sans_entites_externes():
    from openpyxl import xml
    assert xml.DEFUSEDXML
