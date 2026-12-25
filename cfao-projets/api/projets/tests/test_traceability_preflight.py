import json
from io import StringIO
from types import SimpleNamespace

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from django.utils import timezone

from projets import traceability_runtime as runtime
from projets.models import Depot, ObservationTraceabilite


@pytest.fixture
def contexte(projet, settings, monkeypatch):
    depot = Depot.objects.create(projet_id=projet["id"], proprietaire="org", nom="repo")
    settings.SUPERVISION_TRACEABILITY_URL = "http://supervision-api:8000"
    settings.SUPERVISION_TRACEABILITY_ENVIRONMENT = "recette"
    settings.SUPERVISION_TRACEABILITY_KEY = "test-" + "a"*32
    settings.SUPERVISION_TRACEABILITY_TARGETS = '{"org/repo":{"module-x":["app-api"]}}'
    calls = []
    result = {"version": 2, "module": "module-x", "environment": "recette", "availability": "unverified",
              "stale": False, "observed_at": timezone.now().isoformat(),
              "runtime": [{"service": "app-api", "replica": 1, "revision": "a"*40, "state": "ok",
                           "observed_at": timezone.now().isoformat(), "source": "oci_label"}]}
    def get(url, **kwargs):
        calls.append(url)
        return SimpleNamespace(status_code=200, json=lambda: result)
    monkeypatch.setattr(runtime.requests, "get", get)
    return depot, calls, result


def verifier(depot, stdout=None, **overrides):
    args = {"depot": depot.pk, "revision": "a"*40, "environnement": "recette",
            "cible": ["module-x=app-api"], "stdout": stdout or StringIO(), **overrides}
    return call_command("verifier_traceabilite_supervision", **args)


def test_preflight_reel_du_client_sans_activation_ni_ecriture(contexte, settings):
    depot, calls, _ = contexte
    output = StringIO()
    verifier(depot, output)
    report = json.loads(output.getvalue())
    assert report["revision_confirmee"] is True
    assert report["availability"] == "unverified"
    assert report["cibles"] == {"module-x": ["app-api"]}
    assert settings.SUPERVISION_TRACEABILITY_KEY not in output.getvalue()
    verifier(depot)
    assert len(calls) == 2
    depot.refresh_from_db()
    assert not depot.traceabilite_active and not depot.catalogue_academy
    assert not ObservationTraceabilite.objects.filter(depot=depot).exists()


@pytest.mark.parametrize("overrides", [
    {"revision": "abc"}, {"environnement": "production"}, {"cible": ["module-x=other"]},
    {"cible": ["module-x=app-api", "module-x=app-api"]}, {"cible": ["module-x=app-api,app-api"]},
    {"cible": ["module-x=app-api", "unexpected=app-api"]},
])
def test_preflight_refuse_perimetre_ou_identite_avant_reseau(contexte, overrides):
    depot, calls, _ = contexte
    with pytest.raises(CommandError):
        verifier(depot, **overrides)
    assert calls == []


@pytest.mark.parametrize(("field", "value"), [
    ("revision", "b"*40), ("revision", None), ("state", "down"),
])
def test_preflight_echec_ferme_si_revision_ou_runtime_non_conforme(contexte, field, value):
    depot, _, result = contexte
    result["runtime"][0][field] = value
    output = StringIO()
    with pytest.raises(CommandError, match="non conforme"):
        verifier(depot, output)
    assert json.loads(output.getvalue())["revision_confirmee"] is False


def test_preflight_absence_ou_obsolescence(contexte, settings):
    depot, calls, result = contexte
    result["stale"] = True
    with pytest.raises(CommandError, match="non conforme"):
        verifier(depot)
    settings.SUPERVISION_TRACEABILITY_KEY = ""
    with pytest.raises(CommandError, match="non conforme"):
        verifier(depot)
    assert len(calls) == 1
    depot.chemin = "apps"
    depot.save(update_fields=["chemin"])
    with pytest.raises(CommandError, match="dépôt entier"):
        verifier(depot)
    assert len(calls) == 1
