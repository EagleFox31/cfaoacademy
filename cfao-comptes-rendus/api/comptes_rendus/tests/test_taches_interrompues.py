"""Rapports restes en cours au redemarrage du service (revue securite P2-6)."""
import importlib
import time

import pytest

from comptes_rendus import taches
from comptes_rendus.models import TacheRapport

pytestmark = pytest.mark.django_db


def _tache(ident, etat):
    return TacheRapport.objects.create(id=ident, owner="f-a", format="pptx", etat=etat, debut=time.time())


def test_les_taches_en_cours_passent_en_echec_au_demarrage():
    _tache("a", "en_cours"), _tache("b", "pret"), _tache("c", "echec")
    assert taches.abandonner_interrompues() == 1
    a = TacheRapport.objects.get(id="a")
    assert (a.etat, a.erreur) == ("echec", "production interrompue")
    assert TacheRapport.objects.get(id="b").etat == "pret"


def test_le_service_web_les_releve_en_demarrant(monkeypatch):
    appels = []
    monkeypatch.setattr(taches, "abandonner_interrompues", lambda: appels.append(1))
    import config.wsgi  # premier import ou rechargement : le releve se fait a chaque fois
    importlib.reload(config.wsgi)
    assert appels and set(appels) == {1}


def test_une_commande_manage_py_ne_les_touche_pas():
    from django.apps import apps
    _tache("a", "en_cours")
    apps.get_app_config("comptes_rendus").ready()
    assert TacheRapport.objects.get(id="a").etat == "en_cours"
