import json
from io import StringIO
from types import SimpleNamespace
import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from projets import github
from projets.models import Depot, ObservationTraceabilite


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


def test_duplicated_records_never_exported_fresh_or_stored(projet, monkeypatch):
    depot = Depot.objects.create(projet_id=projet["id"], proprietaire="cfao", nom="portail",
                                 traceabilite_active=True)
    duplicate = [{"number": 1}, {"number": 1}]
    monkeypatch.setattr(github, "_get", lambda d, path, params: SimpleNamespace(
        json=lambda: [] if path.endswith("/pulls") else duplicate, links={}))
    output = StringIO()
    with pytest.raises(CommandError, match="Duplicate observation"):
        call_command("observer_traceabilite", depot=depot.pk, stdout=output)
    assert not output.getvalue()

    # An invalid cache written before this guard was installed must not be emitted.
    from django.utils import timezone
    now = timezone.now()
    ObservationTraceabilite.objects.create(depot=depot, dernier_succes=now,
        snapshot={"version": 1, "repository": depot.plein_nom, "observed_at": now.isoformat(),
                  "coverage": {"issues": "complete", "pulls": "complete", "commits": "partial"},
                  "issues": duplicate, "pulls": [], "commits": []})
    with pytest.raises(CommandError, match="Duplicate observation"):
        call_command("observer_traceabilite", depot=depot.pk, stockee=True, stdout=output)
    assert not output.getvalue()



def test_non_list_page_is_not_complete_observation(projet, monkeypatch):
    depot = Depot.objects.create(projet_id=projet["id"], proprietaire="cfao", nom="portail")
    monkeypatch.setattr(github, "_get", lambda *args: SimpleNamespace(json=lambda: {}, links={}))
    output = StringIO()
    with pytest.raises(CommandError, match="pagination invalide"):
        call_command("observer_traceabilite", depot=depot.pk, stdout=output)
    assert not output.getvalue()
