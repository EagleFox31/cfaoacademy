"""Observe deployed revisions, not functional availability. No network on HTTP reads."""
import json
import re
from datetime import timedelta
from urllib.parse import urlsplit

import requests
from django.conf import settings
from django.utils import timezone
from django.utils.dateparse import parse_datetime

NAME = re.compile(r"[A-Za-z0-9_.-]{1,120}")
SHA = re.compile(r"[a-f0-9]{40}")
MAX_AGE = timedelta(minutes=2)
MAX_FUTURE = timedelta(seconds=30)


def fresh(value, now):
    instant = parse_datetime(value) if isinstance(value, str) else None
    return bool(instant and timezone.is_aware(instant) and -MAX_FUTURE <= now - instant <= MAX_AGE)


def compare(document, module, services, revision, now, environment):
    if (document.get("version") != 2 or document.get("module") != module
            or document.get("environment") != environment
            or not environment or document.get("availability") != "unverified"):
        raise ValueError("Invalid observation identity")
    if document.get("stale") is not False or not fresh(document.get("observed_at"), now):
        return {"etat": "obsolete", "revisions": []}
    rows = document["runtime"]
    if not isinstance(rows, list) or len(rows) > 500:
        raise ValueError("Invalid runtime list")
    selected = [x for x in rows if x.get("service") in services]
    if not selected or {x["service"] for x in selected} != set(services):
        return {"etat": "inconnu", "revisions": []}
    keys = [(x["service"], x["replica"]) for x in selected]
    if len(set(keys)) != len(keys):
        raise ValueError("Duplicate replica")
    if any(not fresh(x.get("observed_at"), now) or x.get("source") != "oci_label"
           or not SHA.fullmatch(x.get("revision") or "") for x in selected):
        return {"etat": "inconnu", "revisions": []}
    revisions = sorted({x["revision"] for x in selected})
    etat = ("mixte" if len(revisions) > 1 else "correspond" if revisions == [revision] else "different")
    return {"etat": etat, "revisions": revisions, "observed_at": document["observed_at"],
            "runtime_ok": all(x.get("state") == "ok" for x in selected)}


def normaliser_cibles(targets):
    """Sélecteurs déclaratifs, sans noms ambigus ni doublons."""
    if not isinstance(targets, dict) or len(targets) > 20:
        raise ValueError("Invalid targets")
    for module, services in targets.items():
        if (not isinstance(module, str) or not NAME.fullmatch(module) or module in (".", "..")
                or not isinstance(services, list) or not services or len(services) > 20
                or any(not isinstance(n, str) or not NAME.fullmatch(n) or n in (".", "..") for n in services)
                or len(set(services)) != len(services)):
            raise ValueError("Invalid service selector")
    return {module: sorted(services) for module, services in sorted(targets.items())}


def cibles(depot):
    mapping = json.loads(settings.SUPERVISION_TRACEABILITY_TARGETS)
    if not isinstance(mapping, dict):
        raise ValueError("Invalid targets")
    return normaliser_cibles(mapping.get(depot.plein_nom, {}))


def lire(depot, revision):
    base = settings.SUPERVISION_TRACEABILITY_URL.rstrip("/")
    key = settings.SUPERVISION_TRACEABILITY_KEY
    environment = settings.SUPERVISION_TRACEABILITY_ENVIRONMENT
    if not base or len(key) < 32 or not environment:
        return {"etat": "desactive", "modules": []}
    try:
        parsed = urlsplit(base)
        if (parsed.scheme != "https" and not (parsed.scheme == "http" and parsed.hostname == "supervision-api")
                or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment
                or parsed.path not in ("", "/")):
            raise ValueError("Invalid supervision origin")
        targets = cibles(depot)
    except (ValueError, TypeError, AttributeError):
        return {"etat": "configuration_invalide", "modules": []}
    results = []
    for module, services in sorted(targets.items()):
        try:
            response = requests.get(base + "/api/v1/supervision/modules/" + module + "/revision-observation",
                                    headers={"X-Traceability-Key": key}, timeout=5, allow_redirects=False)
            if response.status_code != 200:
                raise ValueError("Unavailable observation")
            result = compare(response.json(), module, services, revision, timezone.now(), environment)
        except (requests.RequestException, ValueError, TypeError, KeyError, AttributeError):
            result = {"etat": "indisponible", "revisions": []}
        results.append({"module": module, **result})
    return {"etat": "observe" if results else "non_configure", "environnement": environment,
            "revision_catalogue": revision, "availability": "unverified", "modules": results}
