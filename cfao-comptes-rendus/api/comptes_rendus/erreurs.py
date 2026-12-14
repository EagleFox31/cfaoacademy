"""Le journal des erreurs, consultable depuis le portail (`/portail/journal-erreurs`).

Le journal du serveur reste la reference technique ; celui-ci garde, en
base, ce qu'il faut pour retrouver une erreur signalee par un formateur :
qui, quand, quelle action, le message et la pile. La pile ne garde que
les appels et le type de l'exception, jamais son message, qui peut citer des
donnees de stagiaires. Noter une erreur ne doit
jamais en provoquer une autre : tout echec ici est avale.
"""
import json
import logging
import sys
import traceback
from datetime import timedelta

from django.utils import timezone

from core.auth.identity import profil_par_id

from .models import Erreur

journal = logging.getLogger(__name__)

CONSERVATION = timedelta(days=90)
MAXIMUM = 2000            # lignes gardees au plus, par origine
QUOTA_AUTEUR = 30         # signalements du portail par compte et par heure
TAILLE_TEXTE = 20_000     # caracteres gardes par message ou pile
TAILLE_CONTEXTE = 10_000  # octets JSON gardes pour le contexte


def _nom(user, owner):
    profil = getattr(user, "profil", None) or (profil_par_id(owner) if owner else None) or {}
    return " ".join(p for p in (profil.get("firstName"), profil.get("lastName")) if p)[:160]


def _contexte(contexte):
    if not isinstance(contexte, dict):
        return {}
    try:
        brut = json.dumps(contexte, ensure_ascii=False, default=str)
    except (TypeError, ValueError):
        return {}
    # Rechargé depuis le texte : ce qui n'est pas JSON devient sa représentation.
    return json.loads(brut) if len(brut) <= TAILLE_CONTEXTE else {"tronque": brut[:TAILLE_CONTEXTE]}


def type_de(exception):
    """Le nom complet du type d'une exception, sans son message."""
    genre = type(exception)
    return genre.__qualname__ if genre.__module__ == "builtins" else f"{genre.__module__}.{genre.__qualname__}"


def _pile():
    """La pile de l'exception en cours : les appels et le type, sans message."""
    _genre, valeur, trace = sys.exc_info()
    if valeur is None:
        return ""
    appels = "".join(traceback.format_list(traceback.extract_tb(trace)))
    return f"Traceback (most recent call last):\n{appels}{type_de(valeur)}"


def _quota_atteint(origine, owner):
    if origine != "portail":
        return False
    depuis = timezone.now() - timedelta(hours=1)
    return Erreur.objects.filter(origine="portail", owner=owner, le__gte=depuis).count() >= QUOTA_AUTEUR


def noter(origine, action, message="", detail=None, user=None, owner="", contexte=None):
    """Enregistre une erreur ; sans `detail`, la pile de l'exception en cours."""
    try:
        if detail is None:
            detail = _pile()
        owner = str(getattr(user, "id", "") or owner or "")[:128]
        if _quota_atteint(origine, owner):
            return
        Erreur.objects.create(
            origine=origine, action=str(action)[:120], owner=owner, nom=_nom(user, owner),
            message=str(message or "")[:TAILLE_TEXTE], detail=str(detail or "")[-TAILLE_TEXTE:],
            contexte=_contexte(contexte))
        _menage(origine)
    except Exception:  # noqa: BLE001 — le journal ne doit jamais casser une requete
        journal.warning("erreur non notee", exc_info=True)


def _menage(origine):
    """Retire les lignes trop vieilles, puis les plus anciennes de la meme
    origine au-dela du maximum : un portail bavard n'efface pas les erreurs
    du service."""
    Erreur.objects.filter(le__lt=timezone.now() - CONSERVATION).delete()
    lignes = Erreur.objects.filter(origine=origine)
    trop = lignes.order_by("-le", "-id").values_list("id", flat=True)[MAXIMUM:MAXIMUM + 1]
    if trop:
        lignes.filter(id__lte=trop[0]).delete()


class Intercepteur:
    """Note toute exception non rattrapee par une route (reponse 500)."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        return self.get_response(request)

    def process_exception(self, request, exception):
        user = getattr(request, "user", None)
        noter("service", f"{request.method} {request.path}", type_de(exception),
              user=user if getattr(user, "id", None) else None)
        return None
