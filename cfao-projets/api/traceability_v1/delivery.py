"""Read-only interpretation of GitHub deployment observations.

The most recently created deployment and its last status are a delivery signal,
not an authoritative inventory of deployed components or functional availability.
No dependency on Django or on the GitHub client.
"""
import re
from datetime import datetime, timedelta


STATES = {"queued", "pending", "in_progress", "success", "failure", "error", "inactive"}
SHA = re.compile(r"[a-f0-9]{40}")
MAX_ITEMS = 1000
MAX_FUTURE = timedelta(seconds=30)


def observation(payload):
    deployment = payload["deployment"]
    status = payload["deployment_status"]
    state = status["state"]
    if state not in STATES:
        raise ValueError("Unknown deployment state")
    return {"source": "github", "type": "deployment_status",
            "id": str(status["id"]), "deployment_id": str(deployment["id"]),
            "repository": payload["repository"]["full_name"],
            "revision": deployment["sha"],
            "environment": status.get("environment") or deployment["environment"],
            "occurred_at": status["created_at"], "state": state,
            "availability": "unverified"}


def _instant(value, now):
    if not isinstance(value, str):
        raise ValueError("Invalid observation date")
    instant = datetime.fromisoformat(value)
    if instant.utcoffset() is None or instant > now + MAX_FUTURE:
        raise ValueError("Invalid observation date")
    return instant


def _latest(rows, now, validate):
    if len(rows) > MAX_ITEMS:
        raise ValueError("Observation too large")
    seen, selected = set(), None
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("Invalid observation")
        ident = row.get("id")
        if type(ident) is not int or ident <= 0 or ident in seen:
            raise ValueError("Invalid or duplicate identity")
        seen.add(ident)
        key = (_instant(row.get("created_at"), now), ident)
        validate(row, key[0])
        if selected is None or key > selected[0]:
            selected = key, row
    return selected[1] if selected else None


def latest_deployment(rows, environment, now):
    if not environment:
        raise ValueError("Missing expected environment")

    def validate(row, instant):
        if row.get("environment") != environment or not SHA.fullmatch(row.get("sha") or ""):
            raise ValueError("Unexpected deployment identity")

    return _latest(rows, now, validate)


def latest_status(rows, deployment, now):
    started = _instant(deployment.get("created_at"), now)

    def validate(row, instant):
        env = row.get("environment")
        if ((env not in (None, "") and env != deployment["environment"])
                or instant < started or row.get("state") not in STATES):
            raise ValueError("Unexpected deployment status")

    return _latest(rows, now, validate)
