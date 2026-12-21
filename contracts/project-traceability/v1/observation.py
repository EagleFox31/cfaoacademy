"""Read the CFAO Projets observation v1 without inferring functional availability."""
import argparse
import json
import re
import sys
from pathlib import Path

from catalog import ROOT, extract
from correlation import correlate


def project(catalog, snapshot, repository):
    if snapshot.get("version") != 1 or str(snapshot.get("repository", "")).lower() != repository.lower():
        raise ValueError("Unexpected observation version or repository")
    coverage = snapshot.get("coverage") or {}
    if coverage.get("issues") != "complete" or coverage.get("pulls") != "complete" or coverage.get("commits") != "partial":
        raise ValueError("Unexpected observation coverage")
    issues, pulls, commits = (snapshot[key] for key in ("issues", "pulls", "commits"))
    for records, key in ((issues, "number"), (pulls, "number"), (commits, "sha")):
        ids = [row[key] for row in records]
        if len(ids) != len(set(ids)):
            raise ValueError("Duplicate observation identifier")
        if key == "number" and any(type(i) is not int or i < 1 for i in ids):
            raise ValueError("Invalid GitHub number")
        if key == "sha" and any(not isinstance(i, str) or not re.fullmatch(r"[a-f0-9]{40}", i) for i in ids):
            raise ValueError("Invalid commit SHA")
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


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--repository", required=True)
    parser.add_argument("--snapshot", type=Path, help="Read internal JSON, or stdin if omitted")
    args = parser.parse_args()
    snapshot = json.loads(args.snapshot.read_text(encoding="utf-8") if args.snapshot else sys.stdin.read())
    here = Path(__file__).parent
    catalog = extract((ROOT / "backlog.md").read_text(encoding="utf-8"),
                      module_map=json.loads((here / "module-map.json").read_text(encoding="utf-8")))
    print(json.dumps(project(catalog, snapshot, args.repository), ensure_ascii=False))
