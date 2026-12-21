"""Chaque famille du catalogue porte son activité (filtre « Activité » du portail).

Les 9 familles connues sont rangées ici ; une famille inconnue garde une activité vide
(elle reste sa propre activité). Idempotente : ne remplit que les activités vides.
"""
from django.db import migrations, models

ACTIVITY_OF_FAMILY = {
    "techniques-motors": "techniques", "techniques-equipment": "techniques",
    "techniques-yamaha": "techniques",
    "process-sav-motors": "process-sav", "process-sav-equipment": "process-sav",
    "process-parts-motors": "process-parts", "process-parts-equipment": "process-parts",
    "techniques-carrosserie": "carrosserie",
    "conduite-equipment": "conduite",
}


def _fill(apps, schema_editor):
    CatalogFamily = apps.get_model("referential", "CatalogFamily")
    for key, activity in ACTIVITY_OF_FAMILY.items():
        CatalogFamily.objects.filter(key=key, activity="").update(activity=activity)


class Migration(migrations.Migration):

    dependencies = [("referential", "0004_alter_catalogfamily_section")]

    operations = [
        migrations.AddField(
            model_name="catalogfamily", name="activity",
            field=models.CharField(blank=True, default="", max_length=32, choices=[
                ("techniques", "Techniques"), ("process-sav", "Process SAV"),
                ("process-parts", "Process Parts"), ("carrosserie", "Carrosserie"),
                ("conduite", "Conduite")]),
        ),
        migrations.RunPython(_fill, migrations.RunPython.noop),
    ]
