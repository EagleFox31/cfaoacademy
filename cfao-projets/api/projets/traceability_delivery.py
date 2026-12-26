"""Optional read-only GitHub deployment signal; availability is always unverified."""
from django.conf import settings
from django.utils import timezone

from traceability_v1.delivery import latest_deployment, latest_status, observation

from . import github, traceability_runtime


def lire(depot, revision):
    result = {"etat": "desactive", "availability": "unverified"}
    if not settings.GITHUB_TRACEABILITY_DEPLOYMENTS or depot.chemin:
        return result

    environment = settings.SUPERVISION_TRACEABILITY_ENVIRONMENT
    try:
        targets = traceability_runtime.cibles(depot)
        if not environment or not targets or not traceability_runtime.SHA.fullmatch(revision):
            return {**result, "etat": "non_configure"}
    except (ValueError, TypeError, AttributeError):
        return {**result, "etat": "configuration_invalide"}

    now = timezone.now()
    context = {**result, "environnement": environment, "revision_catalogue": revision,
               "observed_at": now.isoformat()}
    prefix = f"/repos/{depot.proprietaire}/{depot.nom}/deployments"
    try:
        # Do not filter by SHA: a newer deployment of another revision, including
        # a rollback, must not be hidden by a success for the catalogue revision.
        deployments = list(github._pages(depot, prefix,
                                        {"environment": environment, "per_page": github.PAR_PAGE},
                                        complete=True))
        deployment = latest_deployment(deployments, environment, now)
        if deployment is None:
            return {**context, "etat": "aucun_deploiement"}
        statuses = list(github._pages(depot, prefix + f"/{deployment['id']}/statuses",
                                      {"per_page": github.PAR_PAGE}, complete=True))
        status = latest_status(statuses, deployment, now)
        if status is None:
            return {**context, "etat": "aucun_statut"}
        signal = observation({"deployment": deployment, "deployment_status": status,
                              "repository": {"full_name": depot.plein_nom}})
        return {**context, "etat": "observe", "signal": signal,
                "revision_correspond": signal["revision"] == revision}
    except (github.ErreurGitHub, ValueError, TypeError, KeyError, AttributeError, OverflowError):
        # No stale success, credentials, response payload or exception text.
        return {**context, "etat": "indisponible"}
