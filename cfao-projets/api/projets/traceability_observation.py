"""Read-only bridge to the A1 traceability contract (snapshot v1)."""
from django.utils import timezone
from . import github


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
              if not row.get("pull_request")]
    pulls = []
    for row in github._pages(depot, prefix + "/pulls", params, complete=True):
        item = _record(row)
        item.update(merged_at=row.get("merged_at"), head_sha=(row.get("head") or {}).get("sha"))
        pulls.append(item)
    # Cached commit history has a bounded initial window and truncated messages.
    commits = list(depot.commits.order_by("sha").values("sha", "message", "branche"))
    return {"version": 1, "repository": depot.plein_nom,
            "observed_at": timezone.now().isoformat(),
            "coverage": {"issues": "complete", "pulls": "complete", "commits": "partial"},
            "issues": sorted(issues, key=lambda x: x["number"]),
            "pulls": sorted(pulls, key=lambda x: x["number"]), "commits": commits}
