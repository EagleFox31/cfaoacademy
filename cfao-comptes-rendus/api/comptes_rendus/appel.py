"""Appel quotidien d'une session (lot L3, CR-35).

Un appel par jour de session : le formateur enregistre un statut par
inscrit (autant de fois qu'il veut), puis le valide. Le serveur seul juge du
jour : un jour a venir ne se valide pas. Un appel valide ne se modifie plus
ici (sa correction avec motif est l'objet du lot L4).

Droits : Cerbos `session_formation`, actions `lire_appel` et `faire_appel`,
demandees a chaque route avec les formateurs de la session.
"""
from datetime import date, timedelta
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Appel, Presence
from .referentiel import SESSION, _erreur, _exiger, _permis, _sessions, formateurs_ids, jours_retenus
from .verrou import nom_de

A_FAIRE = "a_faire"


def aujourdhui():
    """La date du jour dans le fuseau des sites de formation (`CR_FUSEAU_APPEL`),
    seule juge du « jour a venir » : le serveur, lui, tourne en UTC."""
    return timezone.localdate(timezone=ZoneInfo(settings.CR_FUSEAU_APPEL))


def jours_d_appel(session):
    """Les jours ouvres de la session, autant que le compte rendu en retient.

    Une session faite seulement de week-end garde ses jours de calendrier :
    son compte rendu en compte au moins un, l'appel aussi."""
    calendrier = [session.debut + timedelta(days=k) for k in range(session.jours)]
    ouvres = [j for j in calendrier if j.weekday() < 5] or calendrier
    return ouvres[:jours_retenus(session)]


def _inscrits(session):
    return sorted(session.inscriptions.all(), key=lambda i: (i.stagiaire.nom, i.stagiaire.prenom, i.pk))


def _statut(inscription, statuts):
    """Le statut saisi ; a defaut, « absent » pour un stagiaire marque absent de la session."""
    return statuts.get(inscription.pk) or (Presence.ABSENT if inscription.absent else None)


def peut_faire(request, session):
    return _permis(request, SESSION, str(session.pk), "faire_appel", formateurs=formateurs_ids(session))


def appel_json(session, jour, appel=None, peut=False):
    """L'appel du jour tel que l'ecran le montre ; `a_faire` s'il n'existe pas encore.

    Un appel valide garde la liste de ce jour-la ; sinon la liste suit le referentiel,
    et un stagiaire marque absent de la session y arrive deja « absent ».
    `peutFaire` dit a l'ecran s'il propose la saisie (le serveur refuse de toute facon)."""
    statuts = _statuts(appel) if appel else {}
    valide = bool(appel and appel.etat == Appel.VALIDE)
    inscriptions = [i for i in _inscrits(session) if i.pk in statuts] if valide else _inscrits(session)
    inscrits = [{"id": str(i.pk), "nom": i.stagiaire.nom, "prenom": i.stagiaire.prenom, "pays": i.stagiaire.pays,
                 "statut": (statuts.get(i.pk) or None) if valide else _statut(i, statuts)}
                for i in inscriptions]
    return {
        "session": str(session.pk),
        "jour": jour.isoformat(),
        "etat": appel.etat if appel else A_FAIRE,
        "revision": appel.revision if appel else 0,
        "aVenir": jour > aujourdhui(),
        "inscrits": inscrits,
        "restants": sum(1 for i in inscrits if not i["statut"]),
        "modifieLe": appel.modifie_le.isoformat() if appel and appel.revision else None,
        "modifiePar": appel.modifie_par_nom if appel else "",
        "valideLe": appel.valide_le.isoformat() if appel and appel.valide_le else None,
        "validePar": appel.valide_par_nom if appel else "",
        "peutFaire": peut,
    }


def _statuts(appel):
    return {p.inscription_id: p.statut for p in appel.presences.all()}


def _session(request, pk, action):
    """(session, None) si l'action est permise ; (None, 404) sinon ; 403 leve par le PEP."""
    if not str(pk).isdigit():
        return None, _erreur("introuvable", 404)
    session = _sessions().filter(pk=int(pk)).first()
    if not session:
        return None, _erreur("introuvable", 404)
    _exiger(request, SESSION, str(session.pk), action, formateurs=formateurs_ids(session))
    return session, None


def _jour(session, texte):
    try:
        jour = date.fromisoformat(str(texte))
    except ValueError:
        return None
    return jour if jour in jours_d_appel(session) else None


def _appel(session, jour, verrouiller=False):
    qs = Appel.objects.filter(session=session, jour=jour)
    if verrouiller:
        qs = qs.select_for_update()
    return qs.prefetch_related("presences").first()


def _refus(message, code, session, jour, appel, statut=409):
    return Response({"erreur": message, "code": code, "appel": appel_json(session, jour, appel, True)},
                    status=statut)


def _revision(donnees):
    revision = donnees.get("revision") if isinstance(donnees, dict) else None
    return revision if isinstance(revision, int) and not isinstance(revision, bool) and revision >= 0 else None


class AppelsListe(APIView):
    """Les jours d'appel de la session et l'etat de chacun."""

    def get(self, request, pk):
        session, erreur = _session(request, pk, "lire_appel")
        if erreur:
            return erreur
        appels = {a.jour: a for a in Appel.objects.filter(session=session).prefetch_related("presences")}
        # Comme a l'ecran : un inscrit marque absent compte comme renseigne.
        tous = list(session.inscriptions.values_list("pk", "absent"))
        jours = []
        for jour in jours_d_appel(session):
            a = appels.get(jour)
            saisis = {p.inscription_id for p in a.presences.all() if p.statut} if a else set()
            if a and a.etat == Appel.VALIDE:
                inscrits, renseignes = len(a.presences.all()), len(saisis)
            else:
                inscrits, renseignes = len(tous), sum(1 for pk, absent in tous if pk in saisis or absent)
            jours.append({"jour": jour.isoformat(), "etat": a.etat if a else A_FAIRE,
                          "aVenir": jour > aujourdhui(), "inscrits": inscrits, "renseignes": renseignes})
        return Response({"session": str(session.pk), "jours": jours, "peutFaire": peut_faire(request, session)})


class AppelDetail(APIView):
    def get(self, request, pk, jour):
        session, erreur = _session(request, pk, "lire_appel")
        if erreur:
            return erreur
        j = _jour(session, jour)
        if not j:
            return _erreur("introuvable", 404)
        return Response(appel_json(session, j, _appel(session, j), peut_faire(request, session)))

    def put(self, request, pk, jour):
        session, erreur = _session(request, pk, "faire_appel")
        if erreur:
            return erreur
        j = _jour(session, jour)
        if not j:
            return _erreur("introuvable", 404)
        revision = _revision(request.data)
        statuts = request.data.get("statuts") if isinstance(request.data, dict) else None
        if revision is None or not isinstance(statuts, dict):
            return _erreur("« revision » et « statuts » sont attendus", 400)
        inscriptions = {str(i.pk): i for i in session.inscriptions.all()}
        for cle, valeur in statuts.items():
            if cle not in inscriptions:
                return _erreur("stagiaire non inscrit a cette session", 400)
            if valeur not in (None, "", *Presence.STATUTS):
                return _erreur(f"statut inconnu : {valeur}", 400)
        try:
            with transaction.atomic():
                Appel.objects.get_or_create(session=session, jour=j)
        except IntegrityError:
            pass  # cree au meme instant par un collegue : on continue sur le sien
        with transaction.atomic():
            appel = _appel(session, j, verrouiller=True)
            if appel.etat == Appel.VALIDE:
                return _refus("cet appel est deja valide", "appel_valide", session, j, appel)
            if revision != appel.revision:
                return _refus("l'appel a change entre-temps", "conflit", session, j, appel)
            lignes = {p.inscription_id: p for p in appel.presences.all()}
            for cle, valeur in statuts.items():
                inscription = inscriptions[cle]
                ligne = lignes.get(inscription.pk)
                if ligne:
                    if ligne.statut != (valeur or ""):
                        ligne.statut = valeur or ""
                        ligne.save(update_fields=["statut"])
                else:
                    Presence.objects.create(appel=appel, inscription=inscription, statut=valeur or "")
            appel.revision += 1
            appel.modifie_par, appel.modifie_par_nom = request.user.id, nom_de(request.user)
            appel.save()
        return Response(appel_json(session, j, _appel(session, j), True))


class AppelValidation(APIView):
    def post(self, request, pk, jour):
        session, erreur = _session(request, pk, "faire_appel")
        if erreur:
            return erreur
        j = _jour(session, jour)
        if not j:
            return _erreur("introuvable", 404)
        revision = _revision(request.data)
        if revision is None:
            return _erreur("« revision » est attendue", 400)
        with transaction.atomic():
            appel = _appel(session, j, verrouiller=True)
            if j > aujourdhui():
                return _refus("un jour a venir ne se valide pas", "jour_a_venir", session, j, appel, 400)
            if appel and appel.etat == Appel.VALIDE:
                return _refus("cet appel est deja valide", "appel_valide", session, j, appel)
            if not appel:
                return _refus("l'appel n'a pas encore ete enregistre", "incomplet", session, j, appel, 400)
            if revision != appel.revision:
                return _refus("l'appel a change entre-temps", "conflit", session, j, appel)
            vu = appel_json(session, j, appel)
            if vu["restants"]:
                return _refus(f"{vu['restants']} stagiaire(s) sans statut", "incomplet", session, j, appel, 400)
            deja = _statuts(appel)
            Presence.objects.bulk_create([Presence(appel=appel, inscription=i, statut=Presence.ABSENT)
                                          for i in session.inscriptions.filter(absent=True) if i.pk not in deja])
            appel.etat = Appel.VALIDE
            appel.valide_par, appel.valide_par_nom = request.user.id, nom_de(request.user)
            appel.valide_le = timezone.now()
            appel.save()
        return Response(appel_json(session, j, _appel(session, j), True))
