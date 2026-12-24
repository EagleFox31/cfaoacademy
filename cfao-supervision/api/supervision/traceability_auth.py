"""Dedicated machine credential, accepted only by the revision endpoint."""
import secrets

from django.conf import settings
from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import AuthenticationFailed
from core.auth.principal import Principal
from core.authz import cerbos
from core.authz.permissions import CerbosPermission

SERVICE_AUTH = object()


class TraceabilityAuthentication(BaseAuthentication):
    def authenticate(self, request):
        supplied = request.headers.get("X-Traceability-Key")
        if supplied is None:
            return None
        expected = settings.SUPERVISION_TRACEABILITY_KEY
        if len(expected) < 32 or not secrets.compare_digest(expected.encode(), supplied.encode()):
            raise AuthenticationFailed("Authentification refusée.")
        return Principal(id="service-projets-traceability", roles=["service_projets_traceability"]), SERVICE_AUTH

    def authenticate_header(self, request):
        return "X-Traceability-Key"


class RevisionPermission(CerbosPermission):
    def has_permission(self, request, view):
        if request.auth is not SERVICE_AUTH:
            return super().has_permission(request, view)
        module = view.kwargs["project"]
        if (request.method != "GET" or not settings.SUPERVISION_TRACEABILITY_ENVIRONMENT
                or module not in settings.SUPERVISION_TRACEABILITY_MODULES):
            return False
        return cerbos.check(request.user.to_cerbos(), "supervision_revision_observation", module, {}, "read")
