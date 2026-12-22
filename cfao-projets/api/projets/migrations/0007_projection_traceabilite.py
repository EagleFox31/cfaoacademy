from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("projets", "0006_observation_traceabilite")]
    operations = [
        migrations.AddField(model_name="depot", name="catalogue_academy", field=models.BooleanField(default=False)),
        migrations.AddField(model_name="observationtraceabilite", name="projection", field=models.JSONField(default=dict, blank=True)),
        migrations.AddField(model_name="observationtraceabilite", name="projection_erreur", field=models.CharField(max_length=80, blank=True)),
        migrations.AddField(model_name="observationtraceabilite", name="projection_succes", field=models.DateTimeField(null=True, blank=True)),
    ]
