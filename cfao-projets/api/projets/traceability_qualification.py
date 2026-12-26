"""Read qualified subcriteria only from the exact default-branch push CI run."""
import base64
import io
import json
import re
import zipfile

from . import github

LIMIT = 8_000_000
REPORT_LIMIT = 1_000_000


def _criteres_attendus(depot, revision, known):
    path = (f"/repos/{depot.proprietaire}/{depot.nom}/contents/"
            "contracts/project-traceability/v1/qualification-map.json")
    fichier = github._get(depot, path, {"ref": revision}).json()
    if (fichier.get("type") != "file" or fichier.get("encoding") != "base64"
            or fichier.get("size", 0) > REPORT_LIMIT):
        raise ValueError("Unsupported qualification map")
    encoded = "".join(fichier["content"].split())
    if len(encoded) > (REPORT_LIMIT + 2) // 3 * 4:
        raise ValueError("Oversized qualification map")
    decoded = base64.b64decode(encoded, validate=True)
    if len(decoded) > REPORT_LIMIT:
        raise ValueError("Oversized qualification map")
    mapping = json.loads(decoded)
    if mapping["version"] != 1 or not isinstance(mapping["criteria"], list):
        raise ValueError("Unsupported qualification map")
    expected = set()
    for row in mapping["criteria"]:
        feature, ident = row["feature"], row["id"]
        if (feature not in known or not re.fullmatch(r"[a-zA-Z0-9_.-]{1,80}", ident)
                or (feature, ident) in expected):
            raise ValueError("Invalid mapped criterion")
        expected.add((feature, ident))
    return expected


def lire(depot, revision, known):
    prefix = f"/repos/{depot.proprietaire}/{depot.nom}/actions"
    response = github._get(depot, prefix + "/workflows/ci.yml/runs",
                           {"head_sha": revision, "branch": depot.branche_par_defaut,
                            "event": "push", "per_page": 10}).json()
    runs = [x for x in response["workflow_runs"] if x.get("head_sha") == revision
            and x.get("event") == "push" and x.get("head_branch") == depot.branche_par_defaut
            and (x.get("head_repository") or {}).get("full_name", "").lower() == depot.plein_nom.lower()]
    if not runs:
        return {"etat": "indisponible", "criteria": []}
    run = max(runs, key=lambda x: x["id"])
    if run["status"] != "completed" or run.get("conclusion") not in ("success", "failure"):
        return {"etat": "indisponible", "criteria": []}
    run_id = int(run["id"])
    artifacts = github._get(depot, prefix + f"/runs/{run_id}/artifacts",
                            {"name": "traceability-inventory", "per_page": 100}).json()
    candidates = [a for a in artifacts["artifacts"] if a["name"] == "traceability-inventory" and not a["expired"]]
    if len(candidates) != 1 or candidates[0]["size_in_bytes"] > LIMIT:
        return {"etat": "indisponible", "criteria": []}
    body = github._get(depot, prefix + f"/artifacts/{int(candidates[0]['id'])}/zip").content
    if len(body) > LIMIT:
        raise ValueError("Artifact too large")
    with zipfile.ZipFile(io.BytesIO(body)) as archive:
        matches = [x for x in archive.infolist() if x.filename == "qualification.json"]
        if len(matches) != 1 or matches[0].file_size > REPORT_LIMIT:
            raise ValueError("Missing or oversized qualification report")
        report = json.loads(archive.read(matches[0]))
    if (report["version"] != 1 or report["revision"] != revision
            or report["repository"].lower() != depot.plein_nom.lower()
            or report["run_id"] != run_id or report["run_attempt"] != run["run_attempt"]
            or report["scope"] != "mapped_subcriteria_only"):
        raise ValueError("Qualification provenance mismatch")
    results, seen = [], set()
    for row in report["criteria"]:
        feature, ident, state = row["feature"], row["id"], row["result"]
        if (feature not in known or not re.fullmatch(r"[a-zA-Z0-9_.-]{1,80}", ident)
                or state not in ("passed", "failed", "pending") or (feature, ident) in seen):
            raise ValueError("Invalid criterion")
        seen.add((feature, ident))
        results.append({"feature": feature, "id": ident, "result": state})
    # Le rapport doit couvrir exactement la cartographie de cette révision.
    # Un sous-critère absent ne peut être masqué par un rapport incomplet.
    if seen != _criteres_attendus(depot, revision, known):
        raise ValueError("Qualification criteria mismatch")
    return {"etat": "observe", "run_id": run_id, "revision": revision, "criteria": results}
