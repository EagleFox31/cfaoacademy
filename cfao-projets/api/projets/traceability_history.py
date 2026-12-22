"""Write only changes, within the caller's locked observation transaction."""
from .models import TransitionTraceabilite


def enregistrer(observation, projection, instant):
    precedent = observation.projection
    ancien = {f["id"]: f["maturity"] for f in precedent.get("features", [])}
    nouveau = {f["id"]: f["maturity"] for f in projection["features"]}
    # Existing rows predate this journal: establish their baseline only on a
    # new successful observation, not with invented historical timestamps.
    if not observation.transitions.exists():
        ancien = {}
    changements = []
    for ident in sorted(ancien.keys() | nouveau.keys()):
        avant, apres = ancien.get(ident, ""), nouveau.get(ident, "hors_catalogue")
        if avant != apres:
            changements.append(TransitionTraceabilite(
                observation=observation, fonctionnalite=ident, avant=avant, apres=apres,
                observe_le=instant, revision=projection["revision_catalogue"]))
    TransitionTraceabilite.objects.bulk_create(changements)
