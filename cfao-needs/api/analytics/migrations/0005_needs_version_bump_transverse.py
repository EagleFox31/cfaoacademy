"""Les besoins « toutes marques » (marque NULL) rejoignent la copie de cfao-planning.

Jusqu'ici l'instantané les écartait. Les données n'ont pas changé : sans nouvelle version, ni
le relais (push) ni le tirage (pull) ne renverraient l'instantané. Cette migration saute une
version, comme le trigger (version + 1, ligne dans l'outbox, notification). Idempotente côté
planning : une copie identique n'écrit rien."""
from importlib import import_module

from django.db import migrations

CHANNEL = import_module("analytics.migrations.0002_needs_version_trigger").CHANNEL


def _bump(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return
    with schema_editor.connection.cursor() as cur:
        cur.execute("""
            INSERT INTO analytics_needsstate (id, version, updated_at) VALUES (1, 1, now())
            ON CONFLICT (id) DO UPDATE SET version = analytics_needsstate.version + 1, updated_at = now()
            RETURNING version""")
        version = cur.fetchone()[0]
        cur.execute("""INSERT INTO analytics_needsoutbox (version, created_at, next_attempt_at, attempts, last_error)
                       VALUES (%s, now(), now(), 0, '')""", [version])
        cur.execute("SELECT pg_notify(%s, %s)", [CHANNEL, str(version)])


class Migration(migrations.Migration):

    dependencies = [("analytics", "0004_needs_version_trigger_places")]

    operations = [migrations.RunPython(_bump, migrations.RunPython.noop)]
