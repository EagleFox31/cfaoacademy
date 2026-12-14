"""Appel quotidien d'une session (lot L3, CR-35).

Un appel par jour de session : le formateur enregistre un statut par
inscrit (autant de fois qu'il veut), puis le valide. Le serveur seul juge du
jour : un jour a venir ne se valide pas. Un appel valide ne se modifie plus
par l'enregistrement : il se corrige par une route a part (lot L4), avec un
motif et une trace en ajout seul. Une absence ou un retard peut recevoir un
justificatif photographie (photo re-encodee en JPEG, stockage permanent).

Droits : Cerbos `session_formation`, actions `lire_appel` et `faire_appel`,
demandees a chaque route avec les formateurs de la session. Lire un
justificatif releve de `lire_appel` ; le deposer, le retirer ou corriger un
appel valide, de `faire_appel`.
"""
import logging
from datetime import date, timedelta
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models.signals import post_delete
from django.dispatch import receiver
from django.http import FileResponse
from django.utils import timezone
from rest_framework.response import Response
from rest_framework.views import APIView

import photos
from service import CACHE

from .assiduite import statut_effectif
from .models import Appel, HistoriqueAppel, Inscription, Photo, Presence, verrouiller_session
from .referentiel import SESSION, _erreur, _exiger, _permis, _sessions, formateurs_ids, jours_retenus
from .verrou import nom_de

journal = logging.getLogger(__name__)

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


_effectif = statut_effectif


def peut_faire(request, session):
    return _permis(request, SESSION, str(session.pk), "faire_appel", formateurs=formateurs_ids(session))


def appel_json(session, jour, appel=None, peut=False):
    """L'appel du jour tel que l'ecran le montre ; `a_faire` s'il n'existe pas encore.

    Un appel valide garde la liste de ce jour-la ; sinon la liste suit le referentiel,
    et un stagiaire marque absent de la session y arrive deja « absent ».
    `peutFaire` dit a l'ecran s'il propose la saisie (le serveur refuse de toute facon)."""
    statuts = _statuts(appel) if appel else {}
    lignes = {p.inscription_id: p for p in appel.presences.all()} if appel else {}
    valide = bool(appel and appel.etat == Appel.VALIDE)
    inscriptions = [i for i in _inscrits(session) if i.pk in statuts] if valide else _inscrits(session)
    inscrits = [{"id": str(i.pk), "nom": i.stagiaire.nom, "prenom": i.stagiaire.prenom, "pays": i.stagiaire.pays,
                 "statut": (statuts.get(i.pk) or None) if valide else _statut(i, statuts),
                 "justificatif": _justificatif(lignes.get(i.pk))}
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
        "historique": [{"type": h.type, "le": h.le.isoformat(), "auteur": h.auteur_nom, "motif": h.motif,
                        "changements": h.changements} for h in appel.historique.all()] if appel else [],
    }


def _justificatif(ligne):
    """`{par, le}` si la ligne porte un justificatif, sinon None (l'image se lit par sa route)."""
    if not ligne or not ligne.justificatif:
        return None
    return {"par": ligne.justificatif_par_nom,
            "le": ligne.justificatif_le.isoformat() if ligne.justificatif_le else None}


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
    return qs.prefetch_related("presences", "historique").first()


def _refus(message, code, session, jour, appel, statut=409):
    return Response({"erreur": message, "code": code, "appel": appel_json(session, jour, appel, True)},
                    status=statut)


def _creer_appel(session, j):
    """Cree l'appel du jour sous le verrou de la session ; None si le jour n'en fait plus partie
    (dates corrigees entre-temps par l'administration)."""
    try:
        with transaction.atomic():
            dates = verrouiller_session(session.pk)
            if not dates or not dates[0][0] <= j <= dates[0][1]:
                return None
            Appel.objects.get_or_create(session=session, jour=j)
    except IntegrityError:
        pass  # cree au meme instant par un collegue : on continue sur le sien
    return True


def _inscrits_vivants(session):
    """{id d'inscription: absent} des inscriptions encore presentes, relues sous le verrou de la session."""
    verrouiller_session(session.pk)
    return dict(Inscription.objects.filter(session_id=session.pk).values_list("pk", "absent"))


def _revision(donnees):
    revision = donnees.get("revision") if isinstance(donnees, dict) else None
    return revision if isinstance(revision, int) and not isinstance(revision, bool) and revision >= 0 else None


def _nom_complet(inscription):
    return f"{inscription.stagiaire.nom} {inscription.stagiaire.prenom}".strip()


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
                return _erreur("stagiaire non inscrit à cette session", 400)
            if valeur not in (None, "", *Presence.STATUTS):
                return _erreur(f"statut inconnu : {valeur}", 400)
        if not _creer_appel(session, j):
            return _erreur("ce jour ne fait plus partie de la session", 409, "dates")
        with transaction.atomic():
            vivants = _inscrits_vivants(session)
            appel = _appel(session, j, verrouiller=True)
            if any(inscriptions[cle].pk not in vivants for cle in statuts):
                return _refus("la liste des stagiaires a change entre-temps", "conflit", session, j, appel)
            if appel.etat == Appel.VALIDE:
                return _refus("cet appel est deja valide", "appel_valide", session, j, appel)
            if revision != appel.revision:
                return _refus("l'appel a change entre-temps", "conflit", session, j, appel)
            lignes = {p.inscription_id: p for p in appel.presences.all()}
            retires = []
            for cle, valeur in statuts.items():
                inscription = inscriptions[cle]
                ligne = lignes.get(inscription.pk)
                if ligne:
                    if ligne.statut != (valeur or ""):
                        ligne.statut = valeur or ""
                        champs = ["statut"]
                        if ligne.justificatif and _effectif(ligne.statut, inscription) not in JUSTIFIABLES:
                            _retirer_justificatif(ligne)
                            champs += CHAMPS_JUSTIFICATIF
                            retires.append({"inscription": cle, "nom": _nom_complet(inscription),
                                            "action": "retire", "statut": ligne.statut})
                        ligne.save(update_fields=champs)
                else:
                    Presence.objects.create(appel=appel, inscription=inscription, statut=valeur or "")
            appel.revision += 1
            appel.modifie_par, appel.modifie_par_nom = request.user.id, nom_de(request.user)
            appel.save()
            if retires:
                HistoriqueAppel.objects.create(
                    appel=appel, session_ref=str(session.pk), jour=j, auteur=request.user.id,
                    auteur_nom=nom_de(request.user), type=HistoriqueAppel.JUSTIFICATIF, changements=retires)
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
            verrouiller_session(session.pk)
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


class AppelCorrection(APIView):
    """Corrige les statuts d'un appel valide : motif obligatoire, trace en ajout seul."""

    def post(self, request, pk, jour):
        session, erreur = _session(request, pk, "faire_appel")
        if erreur:
            return erreur
        j = _jour(session, jour)
        if not j:
            return _erreur("introuvable", 404)
        donnees = request.data if isinstance(request.data, dict) else {}
        revision = _revision(donnees)
        statuts = donnees.get("statuts")
        if revision is None or not isinstance(statuts, dict):
            return _erreur("« revision » et « statuts » sont attendus", 400)
        motif = donnees.get("motif")
        motif = motif.strip() if isinstance(motif, str) else ""
        with transaction.atomic():
            appel = _appel(session, j, verrouiller=True)
            if not appel or appel.etat != Appel.VALIDE:
                return _refus("seul un appel valide se corrige", "pas_valide", session, j, appel)
            if revision != appel.revision:
                return _refus("l'appel a change entre-temps", "conflit", session, j, appel)
            if len(motif) < 3:
                return _refus("le motif de la correction est obligatoire", "motif", session, j, appel, 400)
            if len(motif) > MOTIF_MAX:
                return _refus(f"le motif depasse {MOTIF_MAX} caracteres", "motif", session, j, appel, 400)
            lignes = {str(p.inscription_id): p for p in appel.presences.select_related("inscription__stagiaire")}
            for cle, valeur in statuts.items():
                if cle not in lignes:
                    return _refus("stagiaire absent de cet appel", "inscrit", session, j, appel, 400)
                if valeur not in Presence.STATUTS:
                    return _refus(f"statut inconnu : {valeur}", "statut_inconnu", session, j, appel, 400)
            modifiees = []
            for cle, valeur in statuts.items():
                ligne = lignes[cle]
                if ligne.statut == valeur:
                    continue
                changement = {"inscription": cle, "nom": _nom_complet(ligne.inscription),
                              "avant": ligne.statut, "apres": valeur}
                ligne.statut = valeur
                champs = ["statut"]
                if ligne.justificatif and _effectif(valeur, ligne.inscription) not in JUSTIFIABLES:
                    _retirer_justificatif(ligne)
                    champs += CHAMPS_JUSTIFICATIF
                    changement["justificatifRetire"] = True
                modifiees.append((ligne, champs, changement))
            if not modifiees:
                return _refus("aucun statut ne change", "aucun_changement", session, j, appel, 400)
            for ligne, champs, _ in modifiees:
                ligne.save(update_fields=champs)
            appel.revision += 1
            appel.modifie_par, appel.modifie_par_nom = request.user.id, nom_de(request.user)
            appel.save()
            HistoriqueAppel.objects.create(
                appel=appel, session_ref=str(session.pk), jour=j, auteur=request.user.id,
                auteur_nom=nom_de(request.user), type=HistoriqueAppel.CORRECTION, motif=motif, changements=[c for _, _, c in modifiees])
        return Response(appel_json(session, j, _appel(session, j), True))


JUSTIFIABLES = (Presence.RETARD, Presence.ABSENT, Presence.ABSENT_EXCUSE)
CHAMPS_JUSTIFICATIF = ["justificatif", "justificatif_par", "justificatif_par_nom", "justificatif_le"]
MOTIF_MAX = 500


def _retirer_justificatif(ligne):
    """Vide le justificatif de la ligne ; son image est effacee une fois la transaction validee."""
    ancien = ligne.justificatif
    ligne.justificatif, ligne.justificatif_par, ligne.justificatif_par_nom = "", "", ""
    ligne.justificatif_le = None
    if ancien:
        transaction.on_commit(lambda: _liberer(ancien))


def _liberer(ident):
    """Efface l'image d'un justificatif que plus rien ne designe.

    Le stockage est adresse par empreinte : la meme image peut servir une photo
    de compte rendu (ligne `Photo`) ou un autre justificatif ; elle reste alors."""
    if not ident or Presence.objects.filter(justificatif=ident).exists() or Photo.objects.filter(ident=ident).exists():
        return
    chemin = photos._chemin(ident)
    if chemin:
        try:
            chemin.unlink(missing_ok=True)
        except OSError:  # l'appel est deja enregistre : le fichier restera, on le note
            journal.warning("justificatif %s non efface", ident, exc_info=True)


def _garantir(ident, donnees):
    """Apres validation : si un effacement concurrent a emporte l'image, elle est recrite.

    Le stockage est adresse par empreinte ; un `_liberer` d'un autre appel a pu verifier
    Â« plus rien ne la designe Â» juste avant notre validation."""
    if not photos._chemin(ident):
        try:
            photos.enregistrer(donnees, CACHE)
        except Exception:  # noqa: BLE001 — deja decodee une fois ; on le note sans faire echouer
            journal.warning("justificatif %s non recrit", ident, exc_info=True)


@receiver(post_delete, sender=Presence, dispatch_uid="appel_liberer_justificatif")
def _presence_supprimee(sender, instance, **kwargs):
    """Une ligne supprimee (session, appel effaces) libere aussi l'image de son justificatif."""
    if instance.justificatif:
        ident = instance.justificatif
        transaction.on_commit(lambda: _liberer(ident))


def _ligne_justifiable(appel, insc):
    """La ligne de presence de l'inscrit dans cet appel, ou None."""
    if not appel or not str(insc).isdigit():
        return None
    return (Presence.objects.filter(appel=appel, inscription_id=int(insc))
            .select_related("inscription__stagiaire").first())


class AppelJustificatif(APIView):
    """Depose, remplace ou retire le justificatif d'une absence ou d'un retard.

    Ne change pas la revision : une saisie en cours chez un collegue n'est pas heurtee."""

    def _tracer(self, request, appel, ligne, action):
        HistoriqueAppel.objects.create(
            appel=appel, session_ref=str(appel.session_id), jour=appel.jour,
            auteur=request.user.id, auteur_nom=nom_de(request.user), type=HistoriqueAppel.JUSTIFICATIF,
            changements=[{"inscription": str(ligne.inscription_id), "nom": _nom_complet(ligne.inscription),
                          "action": action}])

    def put(self, request, pk, jour, insc):
        session, erreur = _session(request, pk, "faire_appel")
        if erreur:
            return erreur
        j = _jour(session, jour)
        if not j:
            return _erreur("introuvable", 404)
        inscription = session.inscriptions.filter(pk=int(insc)).first() if str(insc).isdigit() else None
        if not inscription:
            return _erreur("stagiaire introuvable dans cette session", 404, "introuvable")
        donnees = request.body
        if not donnees:
            return _erreur("image attendue", 400, "image")
        # Decodage et ecriture hors verrou : une grosse photo ne bloque pas l'appel des collegues.
        try:
            ident = photos.enregistrer(donnees, CACHE)["id"]
        except photos.Occupe:
            return _erreur("service occupé, réessayez", 503, "occupe")
        except Exception:  # noqa: BLE001 — fichier illisible
            return _erreur("image illisible", 400, "image")
        try:
            reponse = self._joindre(request, session, j, insc, inscription, ident)
        except Exception:
            _liberer(ident)  # rien n'a ete valide : l'image ne doit pas rester orpheline
            raise
        if reponse.status_code == 200:
            _garantir(ident, donnees)
        return reponse

    def _joindre(self, request, session, j, insc, inscription, ident):
        if inscription.absent:
            # Absent de la session : sa ligne ne nait qu'a la validation ; on la cree pour y joindre.
            if not _creer_appel(session, j):
                return _erreur("ce jour ne fait plus partie de la session", 409, "dates")
        with transaction.atomic():
            vivants = _inscrits_vivants(session)
            if inscription.pk not in vivants:
                return _erreur("stagiaire introuvable dans cette session", 404, "introuvable")
            absent = vivants[inscription.pk]  # relu sous le verrou : l'administration a pu le changer
            appel = _appel(session, j, verrouiller=True)
            ligne = _ligne_justifiable(appel, insc)
            if not ligne and appel and appel.etat != Appel.VALIDE and absent:
                ligne = Presence.objects.create(appel=appel, inscription=inscription, statut=Presence.ABSENT)
            refus = None
            if not ligne:
                refus = _refus("enregistrez d'abord le statut de ce stagiaire", "sans_statut", session, j, appel)
            elif _effectif(ligne.statut, ligne.inscription) not in JUSTIFIABLES:
                refus = _refus("un justificatif ne se joint qu'a un retard ou une absence", "statut",
                               session, j, appel)
            if refus:
                transaction.on_commit(lambda: _liberer(ident))
                return refus
            action = "remplace" if ligne.justificatif else "depose"
            if ligne.justificatif and ligne.justificatif != ident:
                ancien = ligne.justificatif
                transaction.on_commit(lambda: _liberer(ancien))
            ligne.justificatif = ident
            ligne.justificatif_par, ligne.justificatif_par_nom = request.user.id, nom_de(request.user)
            ligne.justificatif_le = timezone.now()
            ligne.save(update_fields=CHAMPS_JUSTIFICATIF)
            self._tracer(request, appel, ligne, action)
        return Response(appel_json(session, j, _appel(session, j), True))

    def delete(self, request, pk, jour, insc):
        session, erreur = _session(request, pk, "faire_appel")
        if erreur:
            return erreur
        j = _jour(session, jour)
        if not j:
            return _erreur("introuvable", 404)
        with transaction.atomic():
            appel = _appel(session, j, verrouiller=True)
            ligne = _ligne_justifiable(appel, insc)
            if not ligne or not ligne.justificatif:
                return _refus("aucun justificatif a retirer", "introuvable", session, j, appel, 404)
            _retirer_justificatif(ligne)
            ligne.save(update_fields=CHAMPS_JUSTIFICATIF)
            self._tracer(request, appel, ligne, "retire")
        return Response(appel_json(session, j, _appel(session, j), True))


class AppelJustificatifImage(APIView):
    """L'image du justificatif, en lecture (`lire_appel`) ; jamais mise en cache partage."""

    def get(self, request, pk, jour, insc):
        session, erreur = _session(request, pk, "lire_appel")
        if erreur:
            return erreur
        j = _jour(session, jour)
        if not j:
            return _erreur("introuvable", 404)
        ligne = _ligne_justifiable(_appel(session, j), insc)
        chemin = photos._chemin(ligne.justificatif, CACHE) if ligne and ligne.justificatif else None
        if not chemin:
            return _erreur("introuvable", 404)
        r = FileResponse(open(chemin, "rb"), content_type="image/jpeg")
        r["Cache-Control"] = "private, no-cache"
        return r
