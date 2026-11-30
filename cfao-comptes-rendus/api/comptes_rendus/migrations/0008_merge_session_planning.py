# Jonction : la copie des sessions du planning (0005_session_planning) et la
# suite 0005 à 0007 partent toutes deux de 0004. Aucune table n'est modifiée ici.

from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('comptes_rendus', '0005_session_planning'),
        ('comptes_rendus', '0007_appel_justificatif'),
    ]

    operations = []
