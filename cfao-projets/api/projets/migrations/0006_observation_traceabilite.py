import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("projets", "0005_libelles_roles")]

    operations = [
        migrations.AddField(
            model_name="depot", name="traceabilite_active",
            field=models.BooleanField(default=False),
        ),
        migrations.CreateModel(
            name="ObservationTraceabilite",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("snapshot", models.JSONField(blank=True, default=dict)),
                ("digest", models.CharField(blank=True, max_length=64)),
                ("derniere_tentative", models.DateTimeField(blank=True, null=True)),
                ("dernier_succes", models.DateTimeField(blank=True, null=True)),
                ("derniere_erreur", models.CharField(blank=True, max_length=80)),
                ("depot", models.OneToOneField(on_delete=django.db.models.deletion.CASCADE,
                                              related_name="observation_traceabilite", to="projets.depot")),
            ],
        ),
    ]
