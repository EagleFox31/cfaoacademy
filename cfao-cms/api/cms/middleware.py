"""Duree de session (8 h au plus, 30 min d'inactivite) et reverification periodique."""
import time

from django.conf import settings
from django.contrib.auth import logout
from django.http import HttpResponse, HttpResponseRedirect

from . import authz, oidc

# L'API publique ne lit jamais la session : pas de « Vary: Cookie », pas de redirection.
_LIBRES = ("/health", "/api/", "/cms-admin/login/", "/cms-admin/logout/", "/cms-admin/oidc/")


class SessionOidcMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.path.startswith(_LIBRES) or not request.user.is_authenticated:
            return self.get_response(request)
        s, maintenant = request.session, time.time()
        if (maintenant - s.get("cms_debut", 0) > settings.CMS_SESSION_MAX_S
                or maintenant - s.get("cms_activite", 0) > settings.CMS_SESSION_IDLE_S):
            return self._fermer(request)
        if maintenant - s.get("cms_verifie", 0) > settings.CMS_REVERIF_S:
            try:
                if not oidc.renouveler(request):
                    return self._fermer(request)
            except authz.PdpIndisponible:
                return HttpResponse("Service des droits indisponible, reessayez dans un instant.",
                                    status=503, content_type="text/plain; charset=utf-8")
        s["cms_activite"] = maintenant
        return self.get_response(request)

    @staticmethod
    def _fermer(request):
        logout(request)
        return HttpResponseRedirect("/cms-admin/login/")
