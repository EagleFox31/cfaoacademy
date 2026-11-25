from django.urls import include, path
from wagtail.admin import urls as wagtailadmin_urls
from wagtail.documents import urls as wagtaildocs_urls

from cms import oidc
from cms.views import health

# Aucune page publique n'est rendue ici (ADR 0003) : l'admin Wagtail et /health
# seulement. L'API publique en lecture seule arrive au lot suivant.
urlpatterns = [
    path("health", health, name="health"),
    # Le login Wagtail local disparait : ces routes passent avant celles de Wagtail.
    path("cms-admin/login/", oidc.connexion, name="wagtailadmin_login"),
    path("cms-admin/logout/", oidc.deconnexion, name="wagtailadmin_logout"),
    path("cms-admin/oidc/callback/", oidc.retour, name="cms_oidc_retour"),
    path("cms-admin/", include(wagtailadmin_urls)),
    path("documents/", include(wagtaildocs_urls)),
]
