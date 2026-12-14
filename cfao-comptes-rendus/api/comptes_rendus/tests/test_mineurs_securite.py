"""Corrections mineures de la revue securite (m1, m5)."""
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
