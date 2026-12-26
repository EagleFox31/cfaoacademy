from datetime import timedelta
from types import SimpleNamespace

from django.utils import timezone

from projets import github, traceability_delivery as delivery


def test_opt_in_scoped_latest_and_unverified(settings, monkeypatch):
    now = timezone.now()
    first = (now - timedelta(hours=2)).isoformat()
    second = (now - timedelta(hours=1)).isoformat()
    sha = "a"*40
    depot = SimpleNamespace(proprietaire="org", nom="repo", plein_nom="org/repo", chemin="")
    settings.GITHUB_TRACEABILITY_DEPLOYMENTS = False
    settings.SUPERVISION_TRACEABILITY_ENVIRONMENT = "recette"
    settings.SUPERVISION_TRACEABILITY_TARGETS = '{"org/repo":{"cfao-needs":["needs-api"]}}'
    calls = []
    deployments = [{"id": 9, "sha": sha, "environment": "recette", "created_at": first},
                   {"id": 10, "sha": "b"*40, "environment": "recette", "created_at": second}]
    statuses = [{"id": 5, "state": "inactive", "created_at": now.isoformat()},
                {"id": 4, "state": "success", "environment": "recette", "created_at": second}]

    def pages(d, path, params, *, complete=False):
        assert d is depot and complete is True
        calls.append((path, params))
        if path.endswith("/deployments"):
            assert params == {"environment": "recette", "per_page": github.PAR_PAGE}
            return iter(deployments)
        assert path.endswith("/deployments/10/statuses") and params == {"per_page": github.PAR_PAGE}
        return iter(statuses)

    monkeypatch.setattr(github, "_pages", pages)
    assert delivery.lire(depot, sha)["etat"] == "desactive"
    assert calls == []
    settings.GITHUB_TRACEABILITY_DEPLOYMENTS = True
    assert delivery.lire(SimpleNamespace(plein_nom="other/repo", chemin=""), sha)["etat"] == "non_configure"
    assert calls == []
    result = delivery.lire(depot, sha)
    assert result["etat"] == "observe" and not result["revision_correspond"]
    assert result["signal"]["deployment_id"] == "10" and result["signal"]["state"] == "inactive"
    assert result["availability"] == result["signal"]["availability"] == "unverified"
    assert len(calls) == 2
    statuses.pop(0)
    assert delivery.lire(depot, "b"*40)["signal"]["state"] == "success"
    assert delivery.lire(depot, "b"*40)["availability"] == "unverified"

    statuses.clear()
    assert delivery.lire(depot, sha)["etat"] == "aucun_statut"
    deployments.clear()
    assert delivery.lire(depot, sha)["etat"] == "aucun_deploiement"

    def incomplete(*args, **kwargs):
        raise github.ErreurGitHub("private API response")
    monkeypatch.setattr(github, "_pages", incomplete)
    result = delivery.lire(depot, sha)
    assert result["etat"] == "indisponible" and "signal" not in result
    assert "private" not in str(result)


def test_invalid_results_fail_closed(settings, monkeypatch):
    settings.GITHUB_TRACEABILITY_DEPLOYMENTS = True
    settings.SUPERVISION_TRACEABILITY_ENVIRONMENT = "recette"
    settings.SUPERVISION_TRACEABILITY_TARGETS = '{"org/repo":{"cfao-needs":["needs-api"]}}'
    depot = SimpleNamespace(proprietaire="org", nom="repo", plein_nom="org/repo", chemin="")
    sha = "a"*40
    now = timezone.now().isoformat()
    deployments = [{"id": 10, "sha": sha, "environment": "recette", "created_at": now}]
    statuses = [{"id": 5, "state": "success", "environment": "production", "created_at": now}]
    monkeypatch.setattr(github, "_pages", lambda d, path, params, **kwargs:
                        iter(deployments if path.endswith("/deployments") else statuses))
    assert delivery.lire(depot, sha)["etat"] == "indisponible"
    statuses[0]["environment"] = "recette"
    statuses.append(dict(statuses[0]))
    assert delivery.lire(depot, sha)["etat"] == "indisponible"
    statuses.pop()
    deployments[0]["sha"] = "short"
    assert delivery.lire(depot, sha)["etat"] == "indisponible"



def test_delivery_signal_is_separate_in_projection(settings, monkeypatch):
    import base64

    from projets import traceability_projection as projection
    sha = "a"*40
    depot = SimpleNamespace(proprietaire="org", nom="repo", plein_nom="org/repo", branche_par_defaut="trunk")
    backlog = b"## 15 \xc2\xb7 Projets\n- `15-1` Suivi\n"
    def get(d, path, params):
        assert d is depot
        if path.endswith("/commits"):
            return SimpleNamespace(json=lambda: [{"sha": sha}])
        assert path.endswith("/contents/backlog.md")
        return SimpleNamespace(json=lambda: {"type": "file", "encoding": "base64",
                                               "size": len(backlog),
                                               "content": base64.b64encode(backlog).decode()})
    monkeypatch.setattr(github, "_get", get)
    monkeypatch.setattr(projection.traceability_qualification, "lire",
                        lambda *args: {"etat": "indisponible", "criteria": []})
    runtime = {"etat": "observe", "availability": "unverified", "modules": []}
    signal = {"etat": "observe", "revision_correspond": True,
              "availability": "unverified", "signal": {"state": "success"}}
    monkeypatch.setattr(projection.traceability_runtime, "lire", lambda *args: runtime)
    monkeypatch.setattr(delivery, "lire", lambda *args: signal)
    snap = {"repository": depot.plein_nom, "version": 1,
            "observed_at": timezone.now().isoformat(),
            "coverage": {"issues": "complete", "pulls": "complete", "commits": "partial"},
            "issues": [], "pulls": [], "commits": []}
    result = projection.calculer(depot, snap, "digest")
    assert result["deploiement"] == runtime
    assert result["livraison_github"] == signal
    assert result["features"][0]["maturity"] == "etat_a_confirmer"
