"""C05 : décisions métier versionnées ; aucune promotion de maturité."""
import re
import uuid
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from .models import DecisionTraceabilite, Depot, ObservationTraceabilite


class Invalide(ValueError):
    pass


class Conflit(ValueError):
    pass


def cible(fonctionnalite, revision):
    if not isinstance(fonctionnalite, str) or not re.fullmatch(r"ACADEMY-[0-9]{2}-[0-9]+", fonctionnalite) or len(fonctionnalite) > 80:
        raise Invalide("fonctionnalite invalide")
    if not isinstance(revision, str) or not re.fullmatch(r"[a-f0-9]{40}", revision):
        raise Invalide("revision invalide")


def lignes(depot):
    return DecisionTraceabilite.objects.filter(depot=depot, repository=depot.plein_nom)


def ser(event):
    return {"id": event.pk, "fonctionnalite": event.fonctionnalite, "revision": event.revision,
            "decision": event.decision, "acteur": event.acteur, "motif": event.motif,
            "request_id": str(event.request_id), "precedent": event.precedent,
            "decide_le": event.decide_le.isoformat()}


@transaction.atomic
def decider(depot, acteur, corps):
    if set(corps) != {"fonctionnalite", "revision", "decision", "motif", "request_id", "precedent"}:
        raise Invalide("champs de décision invalides")
    fonctionnalite, revision = corps["fonctionnalite"], corps["revision"]
    cible(fonctionnalite, revision)
    decision, motif, precedent = corps["decision"], corps["motif"], corps["precedent"]
    if decision not in ("approuvee", "revoquee"):
        raise Invalide("decision invalide")
    if not isinstance(motif, str) or not motif.strip() or len(motif) > 1000:
        raise Invalide("motif obligatoire (1000 caractères au plus)")
    if precedent is not None and (type(precedent) is not int or precedent < 1):
        raise Invalide("precedent invalide")
    if not isinstance(acteur, str) or not acteur or len(acteur) > 128:
        raise Invalide("acteur invalide")
    try:
        request_id = uuid.UUID(corps["request_id"])
    except (ValueError, TypeError, AttributeError):
        raise Invalide("request_id invalide") from None

    # Même verrou que le collecteur et l'activation ; le CAS protège les décisions concurrentes.
    courant = Depot.objects.select_for_update().filter(pk=depot.pk, projet_id=depot.projet_id).first()
    if not courant or courant.plein_nom != depot.plein_nom or courant.chemin:
        raise Conflit("depot modifié")
    journal = lignes(courant)
    replay = journal.filter(request_id=request_id).first()
    valeurs = dict(fonctionnalite=fonctionnalite, revision=revision, decision=decision,
                   motif=motif.strip(), acteur=acteur, precedent=precedent)
    if replay:
        if any(getattr(replay, k) != v for k, v in valeurs.items()):
            raise Conflit("request_id déjà utilisé")
        return replay
    dernier = journal.filter(fonctionnalite=fonctionnalite, revision=revision).first()
    if precedent != (dernier.pk if dernier else None):
        raise Conflit("décision précédente modifiée")
    if decision == "revoquee":
        if not dernier or dernier.decision != "approuvee":
            raise Conflit("aucune approbation active")
    else:
        if dernier and dernier.decision == "approuvee":
            raise Conflit("déjà approuvée")
        obs = ObservationTraceabilite.objects.filter(depot=courant).first()
        projection = obs.projection if obs else {}
        if (not courant.traceabilite_active or not courant.catalogue_academy or not obs
                or not obs.projection_succes or timezone.now() - obs.projection_succes > timedelta(hours=2)
                or obs.derniere_erreur or obs.projection_erreur or projection.get("repository") != courant.plein_nom
                or projection.get("revision_catalogue") != revision
                or projection.get("digest_observation") != obs.digest
                or fonctionnalite not in {f["id"] for f in projection.get("features", [])}):
            raise Conflit("révision ou observation non confirmée")
    return DecisionTraceabilite.objects.create(depot=courant, projet_reference=courant.projet_id,
                                               repository=courant.plein_nom, request_id=request_id, **valeurs)
