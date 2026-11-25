from django.urls import include, path
from wagtail.admin import urls as wagtailadmin_urls
from wagtail.documents import urls as wagtaildocs_urls

from cms import api, oidc
from cms.views import health

# Aucune page publique n'est rendue ici (ADR 0003) : l'admin Wagtail et /health
# et l'API publique en lecture seule (GET), avec l'apercu signe des brouillons.
urlpatterns = [
    path("health", health, name="health"),
    path("api/v1/cms/articles", api.liste, name="cms_api_liste"),
    path("api/v1/cms/articles/<slug:slug>", api.detail, name="cms_api_detail"),
    path("api/v1/cms/apercu", api.apercu, name="cms_api_apercu"),
    # Le login Wagtail local disparait : ces routes passent avant celles de Wagtail.
    path("cms-admin/login/", oidc.connexion, name="wagtailadmin_login"),
    path("cms-admin/logout/", oidc.deconnexion, name="wagtailadmin_logout"),
    path("cms-admin/oidc/callback/", oidc.retour, name="cms_oidc_retour"),
    path("cms-admin/", include(wagtailadmin_urls)),
    path("cms-documents/", include(wagtaildocs_urls)),
]
