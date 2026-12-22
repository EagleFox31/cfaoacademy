import base64
from datetime import timedelta
from types import SimpleNamespace

from django.core.management import call_command
from django.utils import timezone

from projets import github, traceability_observation as obs
from projets.models import Depot, ObservationTraceabilite


def test_pipeline_projection_and_authorized_read(projet, client, anonyme, pdp, monkeypatch):
    depot = Depot.objects.create(projet_id=projet["id"], proprietaire="cfao", nom="portail",
                                 branche_par_defaut="trunk")
    call_command("configurer_traceabilite", depot=depot.pk, activer=True, catalogue_academy=True)
    depot.refresh_from_db()
    snapshot = {"version": 1, "repository": depot.plein_nom, "observed_at": timezone.now().isoformat(),
                "coverage": {"issues": "complete", "pulls": "complete", "commits": "partial"},
                "issues": [{"number": 1, "body": "<!-- traceability:ACADEMY-15-1 --> internal text"}],
                "pulls": [{"number": 2, "state": "open", "body": "Refs #1"}], "commits": []}
    monkeypatch.setattr(obs, "observer", lambda d: snapshot)
    backlog = "## 15 · Projets\n- `15-1` Suivi\n- `15-2` Autre\n"
    def lecture(d, path, params):
        assert d.pk == depot.pk
        if path.endswith("/commits"):
            assert params["sha"] == "trunk"
            return SimpleNamespace(json=lambda: [{"sha": "a"*40}])
        if path.endswith("/workflows/ci.yml/runs"):
            return SimpleNamespace(json=lambda: {"workflow_runs": []})
        assert path.endswith("/contents/backlog.md") and params["ref"] == "a"*40
        return SimpleNamespace(json=lambda: {"type": "file", "encoding": "base64", "size": len(backlog),
                                              "content": base64.b64encode(backlog.encode()).decode()})
    monkeypatch.setattr(github, "_get", lecture)
    assert obs.rafraichir(depot) == "observe"
    row = ObservationTraceabilite.objects.get(depot=depot)
    assert [f["maturity"] for f in row.projection["features"]] == ["en_cours_de_realisation", "etat_a_confirmer"]
    url = f"/pj-donnees/projets/{projet['id']}/traceabilite"
    assert anonyme.get(url).status_code == 401
    r = client().get(url)
    assert r.status_code == 200 and r.json()["depots"][0]["a_jour"]
    assert "internal text" not in str(r.json())
    history = url + f"/{depot.pk}/historique"
    initial = client().get(history).json()["transitions"]
    assert len(initial) == 2 and all(not x["avant"] for x in initial)
    assert anonyme.get(history).status_code == 401
    assert pdp.demandes[-1]["action"] == "read"
    assert pdp.demandes[-1]["kind"] == "projet"
    pdp.refuser("projet:read")
    assert client().get(url).status_code == 403
    assert client().get(history).status_code == 403
    pdp.reponse = True

    ObservationTraceabilite.objects.filter(pk=row.pk).update(derniere_tentative=timezone.now()-timedelta(hours=2))
    assert obs.rafraichir(depot) == "observe"
    assert client().get(history).json()["transitions"] == initial
    snapshot["pulls"][0]["state"] = "closed"
    ObservationTraceabilite.objects.filter(pk=row.pk).update(derniere_tentative=timezone.now()-timedelta(hours=2))
    assert obs.rafraichir(depot) == "observe"
    changes = client().get(history, {"fonctionnalite": "ACADEMY-15-1"}).json()["transitions"]
    assert len(changes) == 2 and changes[0]["apres"] == "etat_a_confirmer"
    assert changes[0]["avant"] == "en_cours_de_realisation"
    row.refresh_from_db()

    def fail(*args):
        raise github.ErreurGitHub("non disponible")
    monkeypatch.setattr(github, "_get", fail)
    ObservationTraceabilite.objects.filter(pk=row.pk).update(derniere_tentative=timezone.now()-timedelta(hours=2))
    assert obs.rafraichir(depot) == "observe"
    current = ObservationTraceabilite.objects.get(pk=row.pk)
    assert current.projection == row.projection and current.projection_erreur
    assert not client().get(url).json()["depots"][0]["a_jour"]
    call_command("configurer_traceabilite", depot=depot.pk, desactiver=True)
    assert client().get(url).json() == {"depots": []}
    assert client().get(history).status_code == 404
