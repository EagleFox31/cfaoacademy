"""Read the CFAO Projets observation v1 without inferring functional availability."""
import re
from .correlation import correlate


def validate_snapshot(snapshot, repository):
    """Reject structurally invalid observations before storage or projection."""
    if (not isinstance(snapshot, dict) or type(snapshot.get("version")) is not int
            or snapshot["version"] != 1 or not isinstance(snapshot.get("repository"), str)
            or snapshot["repository"].lower() != repository.lower()):
        raise ValueError("Unexpected observation version or repository")
    coverage = snapshot.get("coverage") or {}
    if (not isinstance(coverage, dict) or coverage.get("issues") != "complete"
            or coverage.get("pulls") != "complete" or coverage.get("commits") != "partial"):
        raise ValueError("Unexpected observation coverage")
    if not isinstance(snapshot.get("observed_at"), str) or not snapshot["observed_at"]:
        raise ValueError("Missing observation timestamp")
    issues, pulls, commits = (snapshot.get(key) for key in ("issues", "pulls", "commits"))
    for records, key in ((issues, "number"), (pulls, "number"), (commits, "sha")):
        if not isinstance(records, list) or any(not isinstance(row, dict) for row in records):
            raise ValueError("Invalid observation records")
        ids = [row.get(key) for row in records]
        if key == "number" and any(type(i) is not int or i < 1 for i in ids):
            raise ValueError("Invalid GitHub number")
        if key == "sha" and any(not isinstance(i, str) or not re.fullmatch(r"[a-f0-9]{40}", i) for i in ids):
            raise ValueError("Invalid commit SHA")
        if len(ids) != len(set(ids)):
            raise ValueError("Duplicate observation identifier")
    # GitHub shares the issue/PR numbering namespace.
    if {row["number"] for row in issues} & {row["number"] for row in pulls}:
        raise ValueError("Duplicate issue/pull identifier")
    return issues, pulls, commits


def project(catalog, snapshot, repository):
    issues, pulls, commits = validate_snapshot(snapshot, repository)
    coverage = snapshot["coverage"]
    rows = correlate(catalog, issues, pulls, commits)
    index = {"issue": {x["number"]: x for x in issues},
             "pull_request": {x["number"]: x for x in pulls},
             "commit": {x["sha"]: x for x in commits}}
    canonical = {x["id"]: set(x["canonical"]) for x in rows if x["kind"] == "issue"}
    features = []
    for feature in catalog["features"]:
        key = feature["id"]
        observed = []
        active = False
        for row in rows:
            if key not in row["features"]:
                continue
            kind, ident = row["kind"], row["id"]
            source = index[kind][ident]
            if kind == "issue":
                state = source.get("state")
            elif kind == "pull_request":
                state = "merged" if source.get("merged_at") else source.get("state")
                # A live PR linked to a canonical issue demonstrates active work,
                # not qualification. Free-text or legacy references remain candidates.
                active |= state == "open" and any(
                    key in canonical.get(n, set()) for n in row["linked_issues"])
            else:
                state = "observed"
            observed.append({"kind": kind, "id": ident, "state": state})
        features.append({"id": key,
                         "maturity": "en_cours_de_realisation" if active else "etat_a_confirmer",
                         "observations": sorted(observed, key=lambda x: (x["kind"], str(x["id"])))})
    return {"version": 1, "repository": repository, "observed_at": snapshot["observed_at"],
            "coverage": coverage, "features": features}
