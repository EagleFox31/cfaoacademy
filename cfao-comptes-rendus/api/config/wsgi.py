import os

from django.core.wsgi import get_wsgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.base")

application = get_wsgi_application()

# Le service web demarre avec un seul processus (docker-compose : --workers 1) :
# les rapports restes « en cours » appartenaient a l'ancien et ne finiront pas.
from comptes_rendus.taches import abandonner_interrompues  # noqa: E402

abandonner_interrompues()
