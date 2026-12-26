import json
from datetime import timedelta
from io import StringIO

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from django.utils import timezone

from projets import github, traceability_observation as obs
from projets.models import Depot, ObservationTraceabilite


def test_periodic_observation_opt_in_idempotent_and_failure(projet, monkeypatch):
    depot = Depot.objects.create(projet_id=projet["id"], proprietaire="cfao", nom="portail")
    appels = []
    def lire(d):
        appels.append(d.pk)
        return {"version": 1, "repository": d.plein_nom, "observed_at": timezone.now().isoformat(),
                "coverage": {"issues": "complete", "pulls": "complete", "commits": "partial"},
                "issues": [], "pulls": [], "commits": []}
    monkeypatch.setattr(obs, "observer", lire)
    monkeypatch.setattr(github, "synchroniser", lambda d: 0)
    call_command("synchroniser_github")
    assert not appels and not ObservationTraceabilite.objects.exists()

    call_command("configurer_traceabilite", depot=depot.pk, activer=True)
    call_command("synchroniser_github")
    initial = ObservationTraceabilite.objects.get(depot=depot)
    assert appels == [depot.pk] and len(initial.digest) == 64
    call_command("synchroniser_github")
    assert len(appels) == 1

    ObservationTraceabilite.objects.filter(pk=initial.pk).update(
        derniere_tentative=timezone.now() - timedelta(hours=2))
    call_command("synchroniser_github")
    actual = ObservationTraceabilite.objects.get(pk=initial.pk)
    assert len(appels) == 2 and actual.snapshot == initial.snapshot
    assert actual.digest == initial.digest and actual.dernier_succes >= initial.dernier_succes

    def erreur(d):
        raise github.ErreurGitHub("internal details")
    monkeypatch.setattr(obs, "observer", erreur)
    ObservationTraceabilite.objects.filter(pk=initial.pk).update(
        derniere_tentative=timezone.now() - timedelta(hours=2))
    call_command("synchroniser_github")
    actual.refresh_from_db()
    assert actual.snapshot == initial.snapshot
    assert actual.derniere_erreur == "ErreurGitHub"
    assert ObservationTraceabilite.objects.count() == 1
    out = StringIO()
    call_command("observer_traceabilite", depot=depot.pk, stockee=True, stdout=out)
    assert json.loads(out.getvalue())["repository"] == depot.plein_nom

    call_command("configurer_traceabilite", depot=depot.pk, desactiver=True)
    assert not ObservationTraceabilite.objects.exists()
    with pytest.raises(CommandError, match="Aucune observation"):
        call_command("observer_traceabilite", depot=depot.pk, stockee=True)


def test_no_subdirectory_opt_in(projet):
    depot = Depot.objects.create(projet_id=projet["id"], proprietaire="cfao", nom="portail",
                                 chemin="apps/mail")
    with pytest.raises(CommandError, match="depot entier"):
        call_command("configurer_traceabilite", depot=depot.pk, activer=True)
    assert obs.rafraichir(depot) == "desactive"
    assert not ObservationTraceabilite.objects.exists()



def test_failure_does_not_block_other_depot_and_changed_payload_replaces(projet, monkeypatch):
    depots = [Depot.objects.create(projet_id=projet["id"], proprietaire="cfao", nom=nom,
                                   traceabilite_active=True) for nom in ("a", "b")]
    counts = {"b": 0}
    def lire(d):
        if d.nom == "a":
            raise github.ErreurGitHub("unavailable")
        counts["b"] += 1
        return {"version": 1, "repository": d.plein_nom, "observed_at": timezone.now().isoformat(),
                "issues": [{"number": counts["b"]}], "pulls": [], "commits": [],
                "coverage": {"issues": "complete", "pulls": "complete", "commits": "partial"}}
    monkeypatch.setattr(obs, "observer", lire)
    monkeypatch.setattr(github, "synchroniser", lambda d: 0)
    call_command("synchroniser_github")
    echec = ObservationTraceabilite.objects.get(depot=depots[0])
    success = ObservationTraceabilite.objects.get(depot=depots[1])
    assert not echec.snapshot and not echec.dernier_succes
    assert success.snapshot["issues"] == [{"number": 1}]
    ObservationTraceabilite.objects.filter(pk=success.pk).update(
        derniere_tentative=timezone.now() - timedelta(hours=2))
    call_command("synchroniser_github")
    ancien_digest = success.digest
    success.refresh_from_db()
    assert success.digest != ancien_digest
    assert success.snapshot["issues"] == [{"number": 2}]
    assert ObservationTraceabilite.objects.count() == 2


def test_invalid_observation_does_not_replace_last_valid_snapshot(projet, monkeypatch):
    depot = Depot.objects.create(projet_id=projet["id"], proprietaire="cfao", nom="portail",
                                 traceabilite_active=True)
    snapshot = {"version": 1, "repository": depot.plein_nom, "observed_at": timezone.now().isoformat(),
                "coverage": {"issues": "complete", "pulls": "complete", "commits": "partial"},
                "issues": [{"number": 1}], "pulls": [], "commits": []}
    monkeypatch.setattr(obs, "observer", lambda d: snapshot)
    assert obs.rafraichir(depot) == "observe"
    initial = ObservationTraceabilite.objects.get(depot=depot)

    snapshot["issues"].append({"number": 1})
    ObservationTraceabilite.objects.filter(pk=initial.pk).update(
        derniere_tentative=timezone.now() - timedelta(hours=2))
    assert obs.rafraichir(depot) == "erreur"
    actual = ObservationTraceabilite.objects.get(pk=initial.pk)
    assert actual.snapshot == initial.snapshot
    assert actual.digest == initial.digest
    assert actual.dernier_succes == initial.dernier_succes
    assert actual.derniere_erreur == "ValueError"

    # The next scheduled attempt can recover without manually purging the cache.
    snapshot["issues"] = [{"number": 2}]
    ObservationTraceabilite.objects.filter(pk=initial.pk).update(
        derniere_tentative=timezone.now() - timedelta(hours=2))
    assert obs.rafraichir(depot) == "observe"
    actual.refresh_from_db()
    assert actual.snapshot["issues"] == [{"number": 2}]
    assert actual.digest != initial.digest and not actual.derniere_erreur


def test_late_attempt_cannot_overwrite_newer_success(projet, monkeypatch):
    depot = Depot.objects.create(projet_id=projet["id"], proprietaire="cfao", nom="portail",
                                 traceabilite_active=True)
    debut = timezone.now()
    horloge = [debut]
    monkeypatch.setattr(obs.timezone, "now", lambda: horloge[0])
    calls = 0

    def lire(d):
        nonlocal calls
        calls += 1
        if calls == 1:
            # A slow or abandoned worker returns after another lease was acquired.
            horloge[0] += timedelta(hours=2)
            assert obs.rafraichir(d) == "observe"
            numero = 1
        else:
            numero = 2
        return {"version": 1, "repository": d.plein_nom, "observed_at": horloge[0].isoformat(),
                "coverage": {"issues": "complete", "pulls": "complete", "commits": "partial"},
                "issues": [{"number": numero}], "pulls": [], "commits": []}

    monkeypatch.setattr(obs, "observer", lire)
    assert obs.rafraichir(depot) == "depasse"
    actual = ObservationTraceabilite.objects.get(depot=depot)
    assert calls == 2 and actual.snapshot["issues"] == [{"number": 2}]
    assert actual.dernier_succes == horloge[0] and not actual.derniere_erreur
