import base64
import io
import json
import zipfile
from types import SimpleNamespace

import pytest

from projets import github, traceability_qualification as q


def test_qualification_reads_only_exact_default_push(monkeypatch):
    depot = SimpleNamespace(proprietaire="org", nom="repo", plein_nom="org/repo", branche_par_defaut="trunk")
    revision = "a"*40
    run = {"id": 5, "head_sha": revision, "head_branch": "trunk", "event": "push",
           "head_repository": {"full_name": "org/repo"}, "status": "completed", "conclusion": "success", "run_attempt": 1}
    report = {"version": 1, "revision": revision, "repository": "org/repo", "run_id": 5, "run_attempt": 1,
              "scope": "mapped_subcriteria_only", "criteria": [{"feature": "A", "id": "c", "result": "passed"}]}
    mapping = {"version": 1, "criteria": [{"feature": "A", "id": "c"}]}
    def get(d, path, params=None):
        if path.endswith("/qualification-map.json"):
            assert params == {"ref": revision}
            raw = json.dumps(mapping).encode()
            return SimpleNamespace(json=lambda: {"type": "file", "encoding": "base64",
                                                   "size": len(raw), "content": base64.b64encode(raw).decode()})
        if path.endswith("/runs"):
            return SimpleNamespace(json=lambda: {"workflow_runs": [run]})
        if path.endswith("/artifacts"):
            return SimpleNamespace(json=lambda: {"artifacts": [{"id": 7, "name": "traceability-inventory",
                                                                 "expired": False, "size_in_bytes": 500}]})
        content = io.BytesIO()
        with zipfile.ZipFile(content, "w") as archive:
            archive.writestr("qualification.json", json.dumps(report))
        return SimpleNamespace(content=content.getvalue())
    monkeypatch.setattr(github, "_get", get)
    assert q.lire(depot, revision, {"A"})["criteria"][0]["result"] == "passed"
    run["event"] = "pull_request"
    assert q.lire(depot, revision, {"A"})["etat"] == "indisponible"
    run["event"] = "push"
    report["revision"] = "b"*40
    with pytest.raises(ValueError, match="provenance"):
        q.lire(depot, revision, {"A"})
    report["revision"] = revision
    report["criteria"][0]["feature"] = "B"
    with pytest.raises(ValueError, match="criterion"):
        q.lire(depot, revision, {"A"})

    report["criteria"][0]["feature"] = "A"
    # Un identifiant connu au catalogue n'est pas nécessairement cartographié.
    report["criteria"][0]["id"] = "non-mapped"
    with pytest.raises(ValueError, match="criteria mismatch"):
        q.lire(depot, revision, {"A"})

    report["criteria"][0]["id"] = "c"
    mapping["criteria"].append({"feature": "A", "id": "d"})
    with pytest.raises(ValueError, match="criteria mismatch"):
        q.lire(depot, revision, {"A"})

    report["criteria"].append({"feature": "A", "id": "d", "result": "pending"})
    assert [row["result"] for row in q.lire(depot, revision, {"A"})["criteria"]] == ["passed", "pending"]
    mapping["criteria"].append({"feature": "A", "id": "d"})
    with pytest.raises(ValueError, match="mapped criterion"):
        q.lire(depot, revision, {"A"})
    mapping["criteria"].pop()
    mapping["version"] = 2
    with pytest.raises(ValueError, match="qualification map"):
        q.lire(depot, revision, {"A"})
    mapping["version"] = 1

    def missing_map(d, path, params=None):
        if path.endswith("/qualification-map.json"):
            raise github.ErreurGitHub("404")
        return get(d, path, params)

    monkeypatch.setattr(github, "_get", missing_map)
    with pytest.raises(github.ErreurGitHub):
        q.lire(depot, revision, {"A"})
