"""Seul backend d'authentification : un compte n'existe que s'il vient de Keycloak.

Il herite de ModelBackend pour les permissions des groupes (Wagtail les lit par has_perm),
mais authenticate() ne reconnait jamais un mot de passe local. Un superuser Django
(y compris cree par createsuperuser) est refuse a chaque requete.
"""
from django.contrib.auth import get_user_model
from django.contrib.auth.backends import ModelBackend


class OidcBackend(ModelBackend):
    def authenticate(self, request, username=None, password=None, **kwargs):
        return None  # la connexion passe par cms.oidc, qui appelle login() avec ce backend

    def get_user(self, user_id):
        user = get_user_model().objects.filter(pk=user_id).first()
        if user is None or not user.is_active or user.is_superuser:
            return None
        return user
