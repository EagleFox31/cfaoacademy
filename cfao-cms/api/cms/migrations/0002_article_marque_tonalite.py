from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("cms", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="articlepage",
            name="marque",
            field=models.CharField(
                blank=True, help_text="Code marque en majuscules (TOYOTA, BYD…), vide sinon.", max_length=40
            ),
        ),
        migrations.AddField(
            model_name="articlepage",
            name="tonalite",
            field=models.CharField(
                choices=[("t1", "Teinte 1"), ("t2", "Teinte 2"), ("t3", "Teinte 3"), ("t4", "Teinte 4")],
                default="t1",
                max_length=2,
            ),
        ),
    ]
