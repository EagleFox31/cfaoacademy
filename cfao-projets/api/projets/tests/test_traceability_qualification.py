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
    def get(d, path, params=None):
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
