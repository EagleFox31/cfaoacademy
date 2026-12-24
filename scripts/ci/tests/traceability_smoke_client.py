"""Appels HTTP réels depuis l'image Projets vers Supervision + Cerbos."""
import os
from types import SimpleNamespace

import django
import requests

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.base")
django.setup()

from django.conf import settings
from projets import traceability_runtime as runtime

depot = SimpleNamespace(plein_nom="smoke/repo")
revision = "a"*40
result = runtime.lire(depot, revision)
assert result["availability"] == "unverified" and result["environnement"] == "recette"
assert {m["module"]: m["etat"] for m in result["modules"]} == {
    "smoke-match": "correspond", "smoke-rollback": "different",
    "smoke-mixed": "mixte", "smoke-missing": "inconnu",
    "smoke-stale": "inconnu", "smoke-denied": "indisponible",
}, result
assert next(m for m in result["modules"] if m["module"] == "smoke-match")["runtime_ok"]
base = settings.SUPERVISION_TRACEABILITY_URL + "/api/v1/supervision"
key = settings.SUPERVISION_TRACEABILITY_KEY
headers = {"X-Traceability-Key": key}
def get(path, headers):
    return requests.get(base + path, headers=headers, timeout=5, allow_redirects=False)
path = "/modules/smoke-match/revision-observation"
assert get(path, {}).status_code == 401
assert get(path, {"X-Traceability-Key": "invalid"}).status_code == 401
assert get("/modules/smoke-denied/revision-observation", headers).status_code == 403
assert get("/overview", headers).status_code in (401, 403)
assert get("/connections", headers).status_code in (401, 403)
assert get(path, headers).json()["environment"] == "recette"
settings.SUPERVISION_TRACEABILITY_ENVIRONMENT = "production"
assert all(m["etat"] == "indisponible" for m in runtime.lire(depot, revision)["modules"])
settings.SUPERVISION_TRACEABILITY_ENVIRONMENT = "recette"
assert runtime.lire(SimpleNamespace(plein_nom="unknown/repo"), revision)["etat"] == "non_configure"
print("Transport HTTP, PDP, périmètre, environnement et comparaison : OK (fixtures synthétiques).")
