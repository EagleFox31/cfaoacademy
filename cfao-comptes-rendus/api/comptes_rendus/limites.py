"""Limitation de debit (revue securite, I1).

Chaque rendu occupe LibreOffice plusieurs secondes : sans plafond, un seul
compte suffirait a saturer le service pour tous les formateurs. Les rendus
se comptent par compte connecte ; la connexion, faite avant toute identite,
par adresse IP (la passerelle nginx la borne aussi).
Les debits sont dans `REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]`.
"""
from rest_framework.throttling import SimpleRateThrottle


class _ParCompte(SimpleRateThrottle):
    def get_cache_key(self, request, view):
        ident = getattr(request.user, "id", None)
        return self.cache_format % {"scope": self.scope, "ident": ident} if ident else None


class Apercu(_ParCompte):
    """Image d'une diapositive (mode apercu)."""
    scope = "apercu"


class Rendu(_ParCompte):
    """Rapport complet, document, lancement d'une production en fond."""
    scope = "rendu"


class Photo(_ParCompte):
    """Photo envoyee pour l'apercu : chaque decodage occupe le processeur (revue P2-2)."""
    scope = "photo"


class ConnexionParIP(SimpleRateThrottle):
    scope = "connexion"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}
