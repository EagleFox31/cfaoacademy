import json
from io import StringIO
from types import SimpleNamespace
import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from projets import github
from projets.models import Depot


def test_observation_reuses_reader_and_excludes_pr_from_issues(projet, monkeypatch):
    depot = Depot.objects.create(projet_id=projet["id"], proprietaire="cfao", nom="portail")
    calls = []
    def fake(depot, path, params):
        calls.append((path, params))
        records = ([{"number": 2, "state": "open", "title": "PR", "head": {"sha": "a"*40}}]
                   if path.endswith("/pulls") else
                   [{"number": 1, "title": "Feature", "body": "<!-- traceability:ACADEMY-15-1 -->",
                     "state": "closed", "user": {"email": "not-exported@example.invalid"}},
                    {"number": 2, "pull_request": {"url": "x"}}])
        return SimpleNamespace(json=lambda: records, links={})
    monkeypatch.setattr(github, "_get", fake)
    output = StringIO()
    call_command("observer_traceabilite", depot=depot.pk, stdout=output)
    snap = json.loads(output.getvalue())
    assert snap["repository"] == "cfao/portail"
    assert [x["number"] for x in snap["issues"]] == [1]
    assert snap["pulls"][0]["head_sha"] == "a"*40
    assert "user" not in snap["issues"][0]
    assert snap["coverage"]["commits"] == "partial"
    assert all(params["state"] == "all" for _, params in calls)
    assert depot.commits.count() == 0


def test_incomplete_or_out_of_scope_never_emits_snapshot(projet, monkeypatch):
    depot = Depot.objects.create(projet_id=projet["id"], proprietaire="cfao", nom="portail")
    monkeypatch.setattr(github, "PAGES_MAX", 1)
    from django.conf import settings
    monkeypatch.setattr(github, "_get", lambda *args: SimpleNamespace(
        json=lambda: [], links={"next": {"url": settings.GITHUB_API_URL + "/next"}}))
    output = StringIO()
    with pytest.raises(CommandError, match="pagination"):
        call_command("observer_traceabilite", depot=depot.pk, stdout=output)
    assert output.getvalue() == ""
    monkeypatch.setattr(github, "_get", lambda *args: SimpleNamespace(
        json=lambda: [], links={"next": {"url": "https://example.invalid/next"}}))
    with pytest.raises(CommandError, match="hors origine"):
        call_command("observer_traceabilite", depot=depot.pk, stdout=output)
    depot.chemin = "apps/mail"
    depot.save(update_fields=["chemin"])
    with pytest.raises(CommandError, match="depot entier"):
        call_command("observer_traceabilite", depot=depot.pk, stdout=output)
