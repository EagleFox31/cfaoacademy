"""Le verrou du compte rendu partage d'une session.

Un seul formateur modifie a la fois. Le serveur n'attend jamais un poste
en veille ou coupe : le verrou est libre apres `CR_VERROU_SIGNE_DE_VIE`
secondes sans signe de vie, ou `CR_VERROU_SAISIE` secondes sans saisie.
Un verrou expire n'est pas prolonge par un signe de vie : son detenteur
doit le reprendre (bouton « Reprendre l'edition »), ce qui echoue si un
collegue l'a pris entre-temps.

Les brouillons a un seul auteur (non lies a une session) n'ont pas de verrou.
"""
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from .models import Brouillon, HistoriqueCompteRendu, Verrou
from .stockage import revision_de


def nom_de(user):
    p = getattr(user, "profil", None) or {}
    return f"{p.get('firstName', '')} {p.get('lastName', '')}".strip() or str(user.id)


def expire(v, maintenant=None):
    maintenant = maintenant or timezone.now()
    return (maintenant - v.signe_de_vie > timedelta(seconds=settings.CR_VERROU_SIGNE_DE_VIE)
            or maintenant - v.derniere_saisie > timedelta(seconds=settings.CR_VERROU_SAISIE))


def _actif(b):
    v = Verrou.objects.filter(brouillon=b).first()
    return v if v and not expire(v) else None


def detenu_par(b, user_id):
    v = _actif(b)
    return bool(v) and v.detenteur == user_id


def libre_ou_a(b, user_id):
    v = _actif(b)
    return not v or v.detenteur == user_id


def etat(b, user_id):
    """Ce que le poste affiche : libre, a lui, ou « En cours de modification par X depuis … »."""
    v = _actif(b)
    rep = {"libre": v is None, "detenu": bool(v) and v.detenteur == user_id,
           "revision": revision_de(b.contenu)}
    if v:
        rep.update({"detenteurNom": v.detenteur_nom, "prisLe": v.pris_le.isoformat()})
    return rep


def _verrouiller_ligne(b):
    """Serialise les prises concurrentes sur un meme compte rendu."""
    return Brouillon.objects.select_for_update().get(pk=b.pk)


def prendre(b, user):
    """Prend (ou reprend) le verrou s'il est libre ou deja a lui ; sinon False."""
    maintenant = timezone.now()
    with transaction.atomic():
        _verrouiller_ligne(b)
        v = Verrou.objects.filter(brouillon=b).first()
        if v and not expire(v, maintenant) and v.detenteur != user.id:
            return False
        if v and v.detenteur == user.id and not expire(v, maintenant):
            v.signe_de_vie = v.derniere_saisie = maintenant
            v.save(update_fields=["signe_de_vie", "derniere_saisie"])
            return True
        Verrou.objects.update_or_create(brouillon=b, defaults={
            "detenteur": user.id, "detenteur_nom": nom_de(user), "pris_le": maintenant,
            "signe_de_vie": maintenant, "derniere_saisie": maintenant})
    return True


def signe_de_vie(b, user_id, saisie=False):
    """Prolonge le verrou de son detenteur ; False s'il l'a perdu (expire ou pris)."""
    maintenant = timezone.now()
    with transaction.atomic():
        _verrouiller_ligne(b)
        v = Verrou.objects.filter(brouillon=b).first()
        if not v or v.detenteur != user_id or expire(v, maintenant):
            return False
        v.signe_de_vie = maintenant
        champs = ["signe_de_vie"]
        if saisie:
            v.derniere_saisie = maintenant
            champs.append("derniere_saisie")
        v.save(update_fields=champs)
    return True


def liberer(b, user_id):
    """Le detenteur rend son verrou (fermeture de l'onglet) ; sans effet sinon."""
    Verrou.objects.filter(brouillon=b, detenteur=user_id).delete()


def liberer_a_la_main(b, user):
    """L'administrateur libere le verrou d'un autre ; trace dans l'historique."""
    with transaction.atomic():
        _verrouiller_ligne(b)
        v = Verrou.objects.filter(brouillon=b).first()
        if not v:
            return False
        HistoriqueCompteRendu.objects.create(
            brouillon=b, ident=b.ident, revision=revision_de(b.contenu),
            auteur=user.id, auteur_nom=nom_de(user),
            changements=[{"rubrique": "verrou", "avant": v.detenteur_nom or v.detenteur,
                          "apres": "libere a la main"}])
        v.delete()
    return True
