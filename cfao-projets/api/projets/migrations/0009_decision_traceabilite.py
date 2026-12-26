import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("projets", "0008_transition_traceabilite")]
    operations = [
        migrations.CreateModel(
            name="DecisionTraceabilite",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("projet_reference", models.PositiveBigIntegerField()),
                ("repository", models.CharField(max_length=201)),
                ("fonctionnalite", models.CharField(max_length=80)),
                ("revision", models.CharField(max_length=40)),
                ("decision", models.CharField(max_length=10, choices=[("approuvee", "Approuvée"), ("revoquee", "Révoquée")])),
                ("acteur", models.CharField(max_length=128)),
                ("motif", models.CharField(max_length=1000)),
                ("request_id", models.UUIDField()),
                ("precedent", models.PositiveBigIntegerField(null=True)),
                ("decide_le", models.DateTimeField(auto_now_add=True)),
                ("depot", models.ForeignKey(null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="decisions_traceabilite", to="projets.depot")),
            ],
            options={"ordering": ("-id",)},
        ),
        migrations.AddConstraint(model_name="decisiontraceabilite", constraint=models.UniqueConstraint(
            fields=("depot", "request_id"), name="trace_decision_request_unique")),
        migrations.AddIndex(model_name="decisiontraceabilite", index=models.Index(
            fields=("depot", "fonctionnalite", "revision", "id"), name="trace_decision_lookup")),
    ]
