import uuid
from datetime import timedelta

from django.core.management import call_command
from django.utils import timezone

from projets.models import DecisionTraceabilite, Depot, ObservationTraceabilite


def test_decision_versionnee_rejeu_revocation_et_autorisation(projet, client, anonyme, pdp):
    depot = Depot.objects.create(projet_id=projet["id"], proprietaire="cfao", nom="portail",
                                 traceabilite_active=True, catalogue_academy=True)
    revision = "a" * 40
    projection = {"repository": depot.plein_nom, "revision_catalogue": revision,
                  "digest_observation": "digest", "features": [{"id": "ACADEMY-15-2", "maturity": "etat_a_confirmer"}]}
    obs = ObservationTraceabilite.objects.create(depot=depot, digest="digest", projection=projection,
                                                  projection_succes=timezone.now())
    url = f"/pj-donnees/projets/{projet['id']}/traceabilite/{depot.pk}/decisions"
    corps = {"fonctionnalite": "ACADEMY-15-2", "revision": revision, "decision": "approuvee",
             "motif": "Recette métier", "request_id": str(uuid.uuid4()), "precedent": None}
    assert anonyme.post(url, corps, format="json").status_code == 401
    pdp.refuser("projet:decide_traceability")
    assert client().post(url, corps, format="json").status_code == 403
    assert not DecisionTraceabilite.objects.exists()
    pdp.reponse = True
    assert client().post(url, {**corps, "acteur": "autre"}, format="json").status_code == 400
    assert client().post(url, {**corps, "revision": "b" * 40}, format="json").status_code == 409
    assert client().post(url, {**corps, "fonctionnalite": "ACADEMY-15-99"}, format="json").status_code == 409

    obs.projection_succes = timezone.now() - timedelta(hours=3)
    obs.save(update_fields=["projection_succes"])
    assert client().post(url, corps, format="json").status_code == 409
    obs.projection_succes = timezone.now()
    obs.save(update_fields=["projection_succes"])
    r = client("s-demo").post(url, corps, format="json")
    assert r.status_code == 200, r.content
    event = r.json()
    assert event["acteur"] == "s-demo" and event["revision"] == revision
    assert client("s-demo").post(url, corps, format="json").json() == event
    assert client("s-demo").post(url, {**corps, "motif": "autre"}, format="json").status_code == 409
    assert client("s-demo").post(url, {**corps, "request_id": str(uuid.uuid4())}, format="json").status_code == 409
    assert DecisionTraceabilite.objects.count() == 1
    obs.refresh_from_db()
    assert obs.projection == projection
    assert pdp.demandes[-1]["action"] == "decide_traceability"

    # Changement de révision/désactivation : révoquer l'approbation historique reste possible.
    call_command("configurer_traceabilite", depot=depot.pk, desactiver=True)
    assert not ObservationTraceabilite.objects.filter(depot=depot).exists()
    revoke = {**corps, "decision": "revoquee", "request_id": str(uuid.uuid4()), "precedent": event["id"]}
    rr = client("s-demo").post(url, revoke, format="json")
    assert rr.status_code == 200, rr.content
    assert client("s-demo").post(url, revoke, format="json").json() == rr.json()
    assert client("s-demo").post(url, corps, format="json").json() == event
    query = {"fonctionnalite": corps["fonctionnalite"], "revision": revision}
    assert [x["decision"] for x in client("s-demo").get(url, query).json()["decisions"]] == ["revoquee", "approuvee"]
    assert client("s-demo").get(url, {**query, "revision": "b" * 40}).json()["decisions"] == []
    assert DecisionTraceabilite.objects.count() == 2
    depot.delete()
    assert DecisionTraceabilite.objects.filter(depot__isnull=True, repository="cfao/portail").count() == 2
