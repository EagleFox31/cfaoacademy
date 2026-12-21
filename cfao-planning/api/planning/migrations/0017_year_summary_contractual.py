from django.db import migrations, models


class Migration(migrations.Migration):
    """Contractuel de l'année ; rempli par `ensure_year_summaries` au démarrage suivant."""

    dependencies = [("planning", "0016_grid_band")]

    operations = [
        migrations.AddField(
            model_name="yearsummary",
            name="contractual",
            field=models.IntegerField(blank=True, null=True),
        ),
    ]
