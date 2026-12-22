import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("projets", "0007_projection_traceabilite")]
    operations = [
        migrations.CreateModel(
            name="TransitionTraceabilite",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("fonctionnalite", models.CharField(max_length=80)),
                ("avant", models.CharField(blank=True, max_length=40)),
                ("apres", models.CharField(max_length=40)),
                ("observe_le", models.DateTimeField()),
                ("revision", models.CharField(max_length=40)),
                ("observation", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="transitions", to="projets.observationtraceabilite")),
            ],
            options={"ordering": ("-observe_le", "-id")},
        ),
        migrations.AddConstraint(model_name="transitiontraceabilite", constraint=models.UniqueConstraint(
            fields=("observation", "fonctionnalite", "observe_le"), name="traceabilite_transition_unique")),
    ]
