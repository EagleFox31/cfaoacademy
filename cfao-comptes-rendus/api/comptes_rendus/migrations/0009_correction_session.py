# Trace des corrections a la main d'une session (administration, tranche T4).

import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('comptes_rendus', '0008_merge_session_planning'),
    ]

    operations = [
        migrations.CreateModel(
            name='CorrectionSession',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('numero', models.CharField(max_length=40)),
                ('auteur', models.CharField(max_length=128)),
                ('auteur_nom', models.CharField(blank=True, default='', max_length=160)),
                ('le', models.DateTimeField(auto_now_add=True, db_index=True)),
                ('changements', models.JSONField(blank=True, default=list)),
                ('session', models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL,
                                              related_name='corrections', to='comptes_rendus.session')),
            ],
            options={
                'ordering': ['-le', '-id'],
            },
        ),
    ]
