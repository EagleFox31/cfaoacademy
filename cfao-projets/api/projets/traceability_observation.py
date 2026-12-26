"""Read-only bridge to the A1 traceability contract (snapshot v1)."""
import hashlib
import json
from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from traceability_v1.observation import validate_snapshot
from . import github, traceability_history, traceability_projection
from .models import Depot, ObservationTraceabilite


def _objet(row):
    if not isinstance(row, dict):
        raise ValueError("Invalid GitHub record")
    return row


def _record(row):
    return {key: row.get(key) for key in ("number", "title", "body", "state", "updated_at")}


def observer(depot):
    # A full repository observation is required: issue/PR numbers are repo-wide.
    # Never expose the rest of a monorepo from a subdirectory-scoped Depot.
    if depot.chemin:
        raise ValueError("Observation reservee au depot entier")
    prefix = f"/repos/{depot.proprietaire}/{depot.nom}"
    params = {"state": "all", "per_page": github.PAR_PAGE}
    issues = [_record(row) for row in github._pages(depot, prefix + "/issues", params, complete=True)
              if not _objet(row).get("pull_request")]
    pulls = []
    for row in github._pages(depot, prefix + "/pulls", params, complete=True):
        item = _record(_objet(row))
        item.update(merged_at=row.get("merged_at"), head_sha=_objet(row.get("head") or {}).get("sha"))
        pulls.append(item)
    # Cached commit history has a bounded initial window and truncated messages.
    commits = list(depot.commits.order_by("sha").values("sha", "message", "branche"))
    snapshot = {"version": 1, "repository": depot.plein_nom,
                "observed_at": timezone.now().isoformat(),
                "coverage": {"issues": "complete", "pulls": "complete", "commits": "partial"},
                "issues": issues, "pulls": pulls, "commits": commits}
    validate_snapshot(snapshot, depot.plein_nom)
    snapshot["issues"].sort(key=lambda x: x["number"])
    snapshot["pulls"].sort(key=lambda x: x["number"])
    return snapshot


INTERVALLE = timedelta(hours=1)


def rafraichir(depot):
    """Une tentative par heure, sans effacer la preuve precedente en cas d'echec."""
    debut = timezone.now()
    with transaction.atomic():
        courant = Depot.objects.select_for_update().get(pk=depot.pk)
        if not courant.traceabilite_active or courant.chemin:
            return "desactive"
        observation, _ = ObservationTraceabilite.objects.get_or_create(depot=courant)
        if observation.derniere_tentative and debut - observation.derniere_tentative < INTERVALLE:
            return "recent"
        observation.derniere_tentative = debut
        observation.save(update_fields=["derniere_tentative"])

    try:
        snapshot = observer(courant)
        # The cache is a source of evidence even without an active catalogue.
        validate_snapshot(snapshot, courant.plein_nom)
        payload = {k: v for k, v in snapshot.items() if k != "observed_at"}
        digest = hashlib.sha256(json.dumps(payload, sort_keys=True, ensure_ascii=False,
                                           separators=(",", ":")).encode("utf-8")).hexdigest()
        erreur = ""
    except (github.ErreurGitHub, ValueError, KeyError, TypeError) as exc:
        erreur = type(exc).__name__  # Ne pas stocker de texte issu de GitHub.
        snapshot = None

    projection, projection_erreur = None, ""
    if snapshot is not None and courant.catalogue_academy:
        try:
            projection = traceability_projection.calculer(courant, snapshot, digest)
        except (github.ErreurGitHub, ValueError, KeyError, TypeError, IndexError, AttributeError) as exc:
            projection_erreur = type(exc).__name__

    with transaction.atomic():
        courant_final = Depot.objects.select_for_update().filter(pk=depot.pk).first()
        if (not courant_final or not courant_final.traceabilite_active or courant_final.chemin
                or courant_final.plein_nom != courant.plein_nom
                or courant_final.jeton_variable != courant.jeton_variable
                or courant_final.catalogue_academy != courant.catalogue_academy):
            return "desactive"
        observation = ObservationTraceabilite.objects.filter(depot=courant_final).first()
        if not observation or observation.derniere_tentative != debut:
            return "depasse"
        observation.derniere_erreur = erreur
        champs = ["derniere_erreur"]
        if snapshot is not None:
            observation.dernier_succes = timezone.now()
            champs.append("dernier_succes")
            if digest != observation.digest:
                observation.snapshot = snapshot
                observation.digest = digest
                champs += ["snapshot", "digest"]
        if courant.catalogue_academy and snapshot is not None:
            observation.projection_erreur = projection_erreur
            champs.append("projection_erreur")
            if projection is not None:
                observation.projection_succes = timezone.now()
                traceability_history.enregistrer(observation, projection, observation.projection_succes)
                champs.append("projection_succes")
                if observation.projection != projection:
                    observation.projection = projection
                    champs.append("projection")
        observation.save(update_fields=champs)
    return "erreur" if erreur else "observe"
