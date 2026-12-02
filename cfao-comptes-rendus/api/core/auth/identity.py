"""Interface d'identite et de perimetre (Pattern Adapter).

Modes geres par DEPLOYMENT_MODE :
- 'standalone' / 'local' : lit un profil local (fichier `PROFILS_LOCAUX`, retouche ou
  complete par la base des comptes `COMPTES_LOCAUX`), sans dependances.
- 'integrated' : interroge l'API centrale de CFAO Academy (GET /api/v1/core/me) avec cache.

L'identifiant passe a `resolve_user` est toujours celui d'une identite
verifiee (`sub` d'un jeton valide, ou cookie signe par le service) : le
cache ne doit jamais etre indexe par une valeur choisie par le navigateur.
"""
import hashlib
import json
import logging
from pathlib import Path
from typing import Any, Dict, Optional, Protocol

import requests
from django.conf import settings
from django.core.cache import cache

DUREE_CACHE = 60
journal = logging.getLogger(__name__)


class IdentityProvider(Protocol):
    def resolve_user(self, user_id: str, raw_token: str = "") -> Dict[str, Any]:
        """Retourne le dictionnaire des roles et attributs du perimetre utilisateur."""
        ...


def profils_fichier() -> list:
    try:
        profils = json.loads(Path(settings.PROFILS_LOCAUX).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return [p for p in profils if isinstance(p, dict)] if isinstance(profils, list) else []


RETOUCHES = ("roles", "firstName", "lastName")


def fichier_lisible() -> bool:
    """Vrai si `PROFILS_LOCAUX` se lit : illisible, il ne doit pas passer pour vide."""
    try:
        return isinstance(json.loads(Path(settings.PROFILS_LOCAUX).read_text(encoding="utf-8")), list)
    except (OSError, ValueError, TypeError):
        return False


def empreinte_fichier(profil: dict) -> str:
    """L'empreinte d'un profil du fichier (id, roles, nom) : une retouche ne vaut que pour elle."""
    texte = json.dumps({k: profil.get(k) for k in ("id", *RETOUCHES)}, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(texte.encode()).hexdigest()[:16]


def _fusion(lignes=None) -> list:
    """[(profil, actif)] : le fichier `PROFILS_LOCAUX`, puis la base des comptes (D4).

    Un compte du fichier garde son profil ; les retouches de l'administration
    (`origine` `fichier` : roles, nom) s'y appliquent tant que sa ligne du
    fichier n'a pas change (`base`, son empreinte) : modifiee, retiree puis
    remise, c'est de nouveau le fichier qui fait foi. L'etat `actif` de la
    base s'applique toujours (un compte desactive le reste). Un compte cree a
    l'ecran (`origine` `ecran`) n'existe que dans la base, et il est ecarte si
    son id est deja celui d'un compte du fichier. Une ligne sans origine ne
    donne aucun profil. `lignes` : celles d'une transaction en cours (`comptes.lignes(cx)`).
    """
    from . import comptes
    if lignes is None:
        lignes = comptes.lignes()
    vus, ids, resultat = set(), set(), []
    for profil in profils_fichier():
        identifiant = str(profil.get("identifiant", "")).strip().lower()
        ligne = lignes.get(identifiant) if identifiant else None
        vus.add(identifiant)
        ids.add(str(profil.get("id", "")).lower())
        retouche = (ligne or {}).get("profil") or {}
        if retouche.get("origine") == "fichier" and retouche.get("base") == empreinte_fichier(profil):
            profil = {**profil, **{k: retouche[k] for k in RETOUCHES if k in retouche}}
        resultat.append((profil, not ligne or ligne["actif"]))
    for identifiant, ligne in lignes.items():
        cree = ligne["profil"] or {}
        if identifiant in vus or cree.get("origine") != "ecran" or not cree.get("id"):
            continue
        if str(cree["id"]).lower() in ids:
            # Il heriterait des droits et des donnees du compte du fichier.
            journal.warning("compte %s ecarte : son id %s est deja pris", identifiant, cree["id"])
            continue
        ids.add(str(cree["id"]).lower())
        resultat.append((cree, ligne["actif"]))
    return resultat


def profils_locaux(actifs_seulement: bool = False) -> list:
    """Les profils locaux ; les comptes desactives y restent (noms des auteurs), sauf sur demande."""
    return [p for p, actif in _fusion() if actif or not actifs_seulement]


def comptes_locaux() -> list:
    """[(profil, actif)] pour l'ecran d'administration des comptes."""
    return _fusion()


def profil_connu(identifiant: str) -> bool:
    """Vrai si un profil porte cet identifiant, que le compte soit actif ou non."""
    identifiant = (identifiant or "").strip().lower()
    return any(str(p.get("identifiant", "")).lower() == identifiant for p in profils_locaux())


def profil_local(identifiant: str) -> Optional[Dict[str, Any]]:
    """Le profil local actif qui porte cet identifiant de connexion, ou None."""
    identifiant = (identifiant or "").strip().lower()
    return next((p for p in profils_locaux(actifs_seulement=True)
                 if str(p.get("identifiant", "")).lower() == identifiant), None)


def profil_par_id(user_id: str) -> Optional[Dict[str, Any]]:
    """Le profil local actif de cet id (sans l'identifiant de connexion), ou None.

    Un compte desactive n'a plus de profil : ses sessions ouvertes sont
    refusees a la requete suivante (`LocaleAuthentication`).
    """
    for profil in profils_locaux(actifs_seulement=True):
        if profil.get("id") == user_id:
            return {k: v for k, v in profil.items() if k not in ("identifiant", "origine", "base")}
    return None


def identifiant_par_id(user_id: str) -> str:
    """L'identifiant de connexion du profil local actif de cet id, ou une chaine vide."""
    for profil in profils_locaux(actifs_seulement=True):
        if profil.get("id") == user_id:
            return str(profil.get("identifiant", ""))
    return ""


class LocalMockIdentityProvider:
    """Modes autonome et local : profils locaux (`PROFILS_LOCAUX` et base des comptes)."""

    def resolve_user(self, user_id: str, raw_token: str = "") -> Dict[str, Any]:
        profil = profil_par_id(user_id)
        if profil:
            return profil
        return {
            "id": user_id or "demo-user",
            "roles": ["workshop_manager"],
            "scopeNodes": ["CMR", "CMR-DLA"],
            "brands": ["TOYOTA", "PEUGEOT"],
            "email": "chef.atelier@cfao.com",
            "locale": "fr",
        }


class PlatformIdentityProvider:
    """Mode integre : appel securise vers CFAO Core."""

    def resolve_user(self, user_id: str, raw_token: str = "") -> Dict[str, Any]:
        cache_key = f"user:scope:{user_id}"
        resolved = cache.get(cache_key)
        if resolved is not None:
            return resolved

        url = f"{settings.PLATFORM_CORE_URL.rstrip('/')}/api/v1/core/me"
        try:
            resp = requests.get(
                url,
                headers={"Authorization": f"Bearer {raw_token}"},
                timeout=5,
            )
            resp.raise_for_status()
            data = resp.json()
            if str(data.get("id")) != str(user_id):
                raise ValueError("identité différente de celle du jeton")
            cache.set(cache_key, data, timeout=DUREE_CACHE)
            return data
        except Exception:
            # Comportement fail-closed : retourne un dictionnaire minimal sans droits
            return {"id": user_id, "roles": [], "scopeNodes": [], "brands": []}


def get_identity_provider() -> IdentityProvider:
    if getattr(settings, "DEPLOYMENT_MODE", "standalone") == "integrated":
        return PlatformIdentityProvider()
    return LocalMockIdentityProvider()
