from datetime import timedelta
from pathlib import Path
from types import SimpleNamespace
import json

import pytest
from django.utils import timezone
from jsonschema import Draft202012Validator, FormatChecker

from projets import traceability_runtime as runtime


def document(now):
    return {"version": 2, "module": "cfao-needs", "environment": "recette", "availability": "unverified",
            "observed_at": now.isoformat(), "stale": False,
            "runtime": [{"service": "needs-api", "replica": 1, "source": "oci_label", "revision": "a"*40,
                         "state": "ok", "observed_at": now.isoformat()}]}


def test_compare_exact_revision_rollback_mixed_missing_stale():
    now = timezone.now()
    data = document(now)
    schema_path = Path(__file__).resolve().parents[4] / "cfao-supervision/api/supervision/contract/revision-observation.schema.json"
    Draft202012Validator(json.loads(schema_path.read_text()), format_checker=FormatChecker()).validate(data)
    def check():
        return runtime.compare(data, "cfao-needs", ["needs-api"], "a"*40, now, "recette")
    assert check()["etat"] == "correspond"
    data["version"] = 1
    with pytest.raises(ValueError, match="identity"):
        check()
    data["version"] = 2
    data["runtime"][0]["revision"] = "b"*40
    assert check()["etat"] == "different"
    data["runtime"].append({**data["runtime"][0], "replica": 2, "revision": "a"*40})
    assert check()["etat"] == "mixte"
    data["runtime"][0]["revision"] = None
    assert check()["etat"] == "inconnu"
    data["stale"] = True
    assert check()["etat"] == "obsolete"
    data["stale"] = False
    data["observed_at"] = (now-timedelta(minutes=3)).isoformat()
    assert check()["etat"] == "obsolete"


def test_machine_client_scoped_and_redirects_refused(settings, monkeypatch):
    settings.SUPERVISION_TRACEABILITY_URL = "http://supervision-api:8000"
    settings.SUPERVISION_TRACEABILITY_ENVIRONMENT = "recette"
    settings.SUPERVISION_TRACEABILITY_KEY = "test-" + "b"*32
    settings.SUPERVISION_TRACEABILITY_TARGETS = '{"org/repo":{"cfao-needs":["needs-api"]}}'
    calls = []
    def get(url, **kwargs):
        calls.append(url)
        assert not kwargs["allow_redirects"] and kwargs["timeout"] == 5
        assert kwargs["headers"]["X-Traceability-Key"] == settings.SUPERVISION_TRACEABILITY_KEY
        return SimpleNamespace(status_code=200, json=lambda: document(timezone.now()))
    monkeypatch.setattr(runtime.requests, "get", get)
    result = runtime.lire(SimpleNamespace(plein_nom="org/repo"), "a"*40)
    assert result["availability"] == "unverified" and result["modules"][0]["etat"] == "correspond"
    assert len(calls) == 1
    settings.SUPERVISION_TRACEABILITY_ENVIRONMENT = "production"
    assert runtime.lire(SimpleNamespace(plein_nom="org/repo"), "a"*40)["modules"][0]["etat"] == "indisponible"
    settings.SUPERVISION_TRACEABILITY_ENVIRONMENT = "recette"
    assert runtime.lire(SimpleNamespace(plein_nom="other/repo"), "a"*40)["modules"] == []
    settings.SUPERVISION_TRACEABILITY_URL = "http://example.invalid"
    assert runtime.lire(SimpleNamespace(plein_nom="org/repo"), "a"*40)["etat"] == "configuration_invalide"
    assert len(calls) == 2
