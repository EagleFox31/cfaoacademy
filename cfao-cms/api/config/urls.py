from django.urls import include, path
from wagtail.admin import urls as wagtailadmin_urls
from wagtail.documents import urls as wagtaildocs_urls

from cms.views import health

# Aucune page publique n'est rendue ici (ADR 0003) : l'admin Wagtail et /health
# seulement. L'API publique en lecture seule arrive au lot suivant.
urlpatterns = [
    path("health", health, name="health"),
    path("cms-admin/", include(wagtailadmin_urls)),
    path("documents/", include(wagtaildocs_urls)),
]
