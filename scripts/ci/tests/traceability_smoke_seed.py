"""Fixtures synthétiques pour une base jetable, exécutées via manage.py shell."""
from datetime import timedelta

from django.utils import timezone
from supervision.models import CollectRun, Container, Module

now = timezone.now()
cases = {
    "smoke-match": ["a"*40],
    "smoke-rollback": ["b"*40],
    "smoke-mixed": ["a"*40, "b"*40],
    "smoke-missing": [""],
    "smoke-stale": ["a"*40],
    "smoke-denied": ["a"*40],
}
for project, revisions in cases.items():
    module, _ = Module.objects.update_or_create(project=project, defaults={"display_name": project})
    for i, rev in enumerate(revisions, 1):
        Container.objects.update_or_create(
            module=module, service="app-api", number=i,
            defaults={"revision": rev, "state": "running", "health": "healthy",
                      "last_seen_at": now - timedelta(minutes=5) if project == "smoke-stale" else now},
        )
CollectRun.objects.update_or_create(source="docker", defaults={"ok": True, "last_success_at": now})
print("Observations synthétiques préparées.")
