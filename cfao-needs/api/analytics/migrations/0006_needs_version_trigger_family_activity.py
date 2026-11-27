"""Le trigger de version suit aussi l'activité, le libellé, le statut et l'ordre des familles.

L'instantané les lit (liste `activities`, détail des lignes) : un changement de l'un d'eux
doit produire une nouvelle version. La migration saute aussi une version (comme 0005),
pour que planning reçoive les activités remplies par `referential.0005`.
"""
from importlib import import_module

from django.db import migrations

_row = import_module("analytics.migrations.0002_needs_version_trigger")._row
_bump = import_module("analytics.migrations.0005_needs_version_bump_transverse")._bump

TABLE = "referential_catalogfamily"
PREVIOUS = ["key", "pole"]
COLUMNS = ["key", "pole", "label", "status", "sort_order", "activity"]


def _recreate(schema_editor, cols: list[str]) -> None:
    if schema_editor.connection.vendor != "postgresql":
        return
    schema_editor.execute(f"DROP TRIGGER IF EXISTS {TABLE}_needs_version_update ON {TABLE}")
    schema_editor.execute(f"""
        CREATE CONSTRAINT TRIGGER {TABLE}_needs_version_update
        AFTER UPDATE ON {TABLE}
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
        WHEN ({_row('OLD', cols)} IS DISTINCT FROM {_row('NEW', cols)})
        EXECUTE FUNCTION analytics_bump_needs_version()""")


def _forward(apps, schema_editor):
    _recreate(schema_editor, COLUMNS)
    _bump(apps, schema_editor)


def _backward(apps, schema_editor):
    _recreate(schema_editor, PREVIOUS)


class Migration(migrations.Migration):

    dependencies = [
        ("analytics", "0005_needs_version_bump_transverse"),
        ("referential", "0005_catalogfamily_activity"),
    ]

    operations = [migrations.RunPython(_forward, _backward)]
