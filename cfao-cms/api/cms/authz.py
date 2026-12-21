"""Client Cerbos du CMS : seule autorite des droits (ADR 0003).

Contrairement aux autres modules, une panne du PDP n'est pas un refus : elle leve
PdpIndisponible, pour que l'appelant repondre 503 sans fermer la session d'un redacteur.
"""
import logging
import uuid

import requests
from django.conf import settings

logger = logging.getLogger(__name__)

# (ressource, action) interroges a chaque connexion et a chaque reverification.
QUESTIONS = (
    ("cms_admin", "access"),
    ("cms_article", "create"),
    ("cms_article", "publish"),
    ("cms_media", "create"),
)


class PdpIndisponible(Exception):
    pass


def decisions(sub: str, roles: list[str]) -> dict[tuple[str, str], bool]:
    """Autorisations de ce compte, en un seul appel au PDP."""
    ressources = {}
    for kind, action in QUESTIONS:
        ressources.setdefault(kind, []).append(action)
    payload = {
        "requestId": str(uuid.uuid4()),
        "principal": {"id": sub, "roles": roles or ["_anon"], "attr": {}},
        "resources": [
            {"resource": {"kind": kind, "id": "cms", "attr": {}}, "actions": actions}
            for kind, actions in ressources.items()
        ],
    }
    try:
        reponse = requests.post(
            settings.CERBOS_HTTP.rstrip("/") + "/api/check/resources", json=payload, timeout=5
        )
        reponse.raise_for_status()
        resultats = reponse.json().get("results", [])
    except (requests.RequestException, ValueError) as exc:
        logger.warning("PDP Cerbos injoignable : %s", type(exc).__name__)
        raise PdpIndisponible from exc
    sortie = {q: False for q in QUESTIONS}
    for r in resultats:
        kind = r.get("resource", {}).get("kind")
        for action, effet in r.get("actions", {}).items():
            if (kind, action) in sortie:
                sortie[(kind, action)] = effet == "EFFECT_ALLOW"
    return sortie
