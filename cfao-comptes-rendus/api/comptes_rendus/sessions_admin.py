"""Correction a la main d'une session par l'administration (D3, tranche T4).

Reserve a l'action `modifier` de la ressource Cerbos `referentiel`
(`admin_referentiel`). Le numero de session ne change jamais. Chaque
correction laisse une trace en ajout seul (`CorrectionSession`).

Garde-fous :
- session venue du planning : il fait foi sur l'en-tete, les dates et les
  animateurs (sa prochaine copie effacerait la correction) ; seuls les
  stagiaires se corrigent ici ;
- dates figees des qu'un compte rendu ou un appel existe pour la session
  (journees deja saisies) ;
- un stagiaire cite par un compte rendu ou un appel ne se retire pas : on le
  marque absent ;
- au reimport du fichier, le fichier l'emporte (choix B) : l'ecran l'annonce.
  Exception, annoncee aussi : l'import reconnait une session a (numero, debut) ;
  apres une correction du debut, il cree une seconde session a l'ancienne date ;
- les comptes rendus deja crees gardent la copie de l'en-tete et des stagiaires
  faite a leur creation : l'ecran le rappelle des que la session a commence.

Concurrence : chaque ecriture verrouille la ligne de la session
(`verrouiller_session`), comme l'appel avant de creer un appel ou une presence.
"""
from datetime import date

from django.db import IntegrityError, transaction
from django.db.models import Q
from rest_framework.response import Response
from rest_framework.views import APIView

from core.auth.identity import profils_locaux

from . import import_referentiel as imp
from .models import Animation, Brouillon, CorrectionSession, Formation, Inscription, Presence, Stagiaire, \
    verrouiller_session
from .models import Session as SessionFormation
from .referentiel import REFERENTIEL, _erreur, _exiger, _sessions, session_json
from .verrou import nom_de

ROLES_FORMATEUR = ("trainer", "ki", "pic")
ENTETE = ("formation", "libelle", "lieu", "pays")
# Longueurs acceptees, envoyees a l'ecran pour qu'il n'en invente pas d'autres.
LIMITES_ECRAN = {"libelle": imp.LIMITES["designation"], "lieu": imp.LIMITES["lieu"], "pays": imp.LIMITES["pays"],
                 "animateur": imp.LIMITE_ANIMATEUR, "nom": imp.LIMITES["nom"], "prenom": imp.LIMITES["prenom"],
                 "joursMax": imp.JOURS_MAX}
LIMITE_CODE = imp.LIMITES["reference"]
LIMITE_COMPTE = imp._limite(Animation.formateur_id)
TRACES_AFFICHEES = 50
DATES = ("debut", "fin")


def _exiger_modifier(request):
    _exiger(request, REFERENTIEL, "*", "modifier")


def _session(pk, verrouiller=False):
    """La session ; `verrouiller` (dans une transaction) prend d'abord le verrou de sa ligne."""
    if not (str(pk).isascii() and str(pk).isdigit()):
        return None
    if verrouiller and not verrouiller_session(int(pk)):
        return None
    return _sessions().filter(pk=int(pk)).first()


def _texte(valeur, limite):
    return " ".join(str(valeur or "").split())[:limite] if valeur is not None else ""


# ── Etat de la session ─────────────────────────────────────────────────

def _brouillons(session):
    return list(Brouillon.objects.filter(Q(contenu__sessionId=str(session.pk)) | Q(session=session)))


def _auteur_protege(session, animation):
    """Erreur 409 si l'animateur est l'auteur du compte rendu de la session :
    le retirer ou changer son compte lui ferait perdre son propre compte rendu."""
    fid = animation.formateur_id
    if not fid or session.animations.filter(formateur_id=fid).exclude(pk=animation.pk).exists():
        return None  # il anime encore la session sous une autre ligne
    if any(b.owner == fid for b in _brouillons(session)):
        return _erreur(f"{animation.nom_fichier} est l'auteur du compte rendu de cette session : "
                       "son compte ne peut pas être retiré", 409, "auteur")
    return None


def _cites(session, brouillons):
    """Ids d'inscription cites par un compte rendu ou deja appeles."""
    ids = {str(i) for i in Presence.objects.filter(appel__session=session)
           .values_list("inscription_id", flat=True)}
    for b in brouillons:
        contenu = b.contenu if isinstance(b.contenu, dict) else {}
        for p in contenu.get("participants") or []:
            if isinstance(p, dict) and p.get("id") is not None:
                ids.add(str(p["id"]))
    return ids


def _droits(session, brouillons):
    """({entete, dates, animateurs, stagiaires}, [motifs])."""
    du_planning = session.source == SessionFormation.PLANNING
    commence = bool(brouillons) or session.appels.exists()
    motifs = []
    if du_planning:
        motifs.append("planning")
    if commence:
        motifs.append("commencee")
    return ({"entete": not du_planning, "dates": not du_planning and not commence,
             "animateurs": not du_planning, "stagiaires": True}, motifs)


def _formateurs():
    """Les comptes actifs qui animent, pour rattacher un animateur."""
    sortie = []
    for p in profils_locaux(actifs_seulement=True):
        if p.get("id") and set(p.get("roles") or []) & set(ROLES_FORMATEUR):
            nom = f"{p.get('firstName', '')} {p.get('lastName', '')}".strip() or str(p.get("identifiant", ""))
            sortie.append({"id": str(p["id"]), "nom": nom})
    return sorted(sortie, key=lambda f: imp.normaliser(f["nom"]))


def _trace_json(t):
    return {"le": t.le.isoformat(), "auteur": t.auteur, "auteurNom": t.auteur_nom, "changements": t.changements}


def etat(session):
    brouillons = _brouillons(session)
    droits, motifs = _droits(session, brouillons)
    cites = _cites(session, brouillons)
    corps = session_json(session)
    corps.update({
        "libelleFichier": session.libelle_fichier,
        "formation": session.formation.code if session.formation else "",
        "animateurs": [{"pk": str(a.pk), "nom": a.nom_fichier, "id": a.formateur_id or "", "externe": a.externe}
                       for a in session.animations.order_by("pk")],
    })
    for p in corps["participants"]:
        p["retirable"] = p["id"] not in cites
    return {
        "session": corps,
        "modifiable": droits,
        "motifs": motifs,
        "formations": [{"code": f.code, "libelle": f.libelle, "marque": f.marque}
                       for f in Formation.objects.order_by("code")],
        "formateurs": _formateurs(),
        "corrections": [_trace_json(t) for t in CorrectionSession.objects.filter(session=session)[:TRACES_AFFICHEES]],
        "limites": LIMITES_ECRAN,
    }


def _tracer(request, session, changements):
    if changements:
        CorrectionSession.objects.create(session=session, numero=session.numero, auteur=request.user.id,
                                         auteur_nom=nom_de(request.user), changements=changements)


def _bloque(champ):
    return _erreur(f"« {champ} » n'est pas modifiable sur cette session", 409, "verrouille")


# ── Routes ─────────────────────────────────────────────────────────────

class SessionCorrection(APIView):
    """GET : la fiche de correction ; PATCH : en-tete et dates."""

    def get(self, request, pk):
        _exiger_modifier(request)
        session = _session(pk)
        if not session:
            return _erreur("introuvable", 404)
        return Response(etat(session))

    def patch(self, request, pk):
        _exiger_modifier(request)
        corps = request.data if isinstance(request.data, dict) else {}
        with transaction.atomic():
            session = _session(pk, verrouiller=True)
            if not session:
                return _erreur("introuvable", 404)
            droits, _ = _droits(session, _brouillons(session))
            for champ in ENTETE:
                if champ in corps and not droits["entete"]:
                    return _bloque(champ)
            for champ in DATES:
                if champ in corps and not droits["dates"]:
                    return _bloque(champ)
            avant = {"formation": session.formation.code if session.formation else "",
                     "libelle": session.libelle_fichier, "lieu": session.lieu, "pays": session.pays,
                     "debut": session.debut.isoformat(), "fin": session.fin.isoformat()}

            if "formation" in corps:
                code = _texte(corps["formation"], LIMITE_CODE)
                formation = Formation.objects.filter(code=code).first() if code else None
                if code and formation is None:
                    return _erreur("formation inconnue", 400)
                session.formation = formation
            if "libelle" in corps:
                libelle = _texte(corps["libelle"], imp.LIMITES["designation"])
                if session.formation is not None and libelle != session.libelle_fichier:
                    return _erreur("le libellé vient de la formation rattachée", 400)
                session.libelle_fichier = libelle
            if "lieu" in corps:
                session.lieu = _texte(corps["lieu"], imp.LIMITES["lieu"])
            if "pays" in corps:
                session.pays = imp.pays_normalise(_texte(corps["pays"], imp.LIMITES["pays"]))[0]
            if any(c in corps for c in DATES):
                try:
                    debut = date.fromisoformat(str(corps.get("debut", avant["debut"])))
                    fin = date.fromisoformat(str(corps.get("fin", avant["fin"])))
                except ValueError:
                    return _erreur("date invalide (AAAA-MM-JJ attendu)", 400)
                if fin < debut:
                    return _erreur("la fin précède le début", 400)
                if (fin - debut).days + 1 > imp.JOURS_MAX:
                    return _erreur(f"{imp.JOURS_MAX} jours au plus", 400)
                if SessionFormation.objects.filter(numero=session.numero, debut=debut) \
                        .exclude(pk=session.pk).exists():
                    return _erreur("une autre session porte ce numéro à cette date", 409, "doublon")
                session.debut, session.fin = debut, fin

            apres = {"formation": session.formation.code if session.formation else "",
                     "libelle": session.libelle_fichier, "lieu": session.lieu, "pays": session.pays,
                     "debut": session.debut.isoformat(), "fin": session.fin.isoformat()}
            changements = [{"champ": c, "avant": avant[c], "apres": apres[c]} for c in avant if avant[c] != apres[c]]
            if changements:
                try:
                    with transaction.atomic():
                        session.save()
                except IntegrityError:
                    return _erreur("une autre session porte ce numéro à cette date", 409, "doublon")
                _tracer(request, session, changements)
        return Response(etat(_session(pk)))


def _formateur_valide(fid):
    return fid == "" or fid in {f["id"] for f in _formateurs()}


class Animateurs(APIView):
    """POST : ajoute un animateur `{nom, formateurId?, externe?}`."""

    def post(self, request, pk):
        _exiger_modifier(request)
        corps = request.data if isinstance(request.data, dict) else {}
        with transaction.atomic():
            session = _session(pk, verrouiller=True)
            if not session:
                return _erreur("introuvable", 404)
            if not _droits(session, [])[0]["animateurs"]:
                return _bloque("animateurs")
            nom = _texte(corps.get("nom"), imp.LIMITE_ANIMATEUR)
            if not nom:
                return _erreur("nom manquant", 400)
            if any(imp.normaliser(a.nom_fichier) == imp.normaliser(nom) for a in session.animations.all()):
                return _erreur("cet animateur est déjà sur la session", 409, "doublon")
            fid = _texte(corps.get("formateurId"), LIMITE_COMPTE)
            if not _formateur_valide(fid):
                return _erreur("compte formateur inconnu", 400)
            externe = corps.get("externe")
            if not isinstance(externe, bool):
                externe = imp._externe(fid, imp._ids_externes())
            try:
                with transaction.atomic():
                    Animation.objects.create(session=session, nom_fichier=nom, formateur_id=fid, externe=externe)
            except IntegrityError:
                return _erreur("cet animateur est déjà sur la session", 409, "doublon")
            _tracer(request, session, [{"champ": "animateur", "avant": "", "apres": nom}])
        return Response(etat(_session(pk)), status=201)


class Animateur(APIView):
    """PATCH : rattache a un compte ou change `externe` ; DELETE : retire."""

    def _trouver(self, request, pk, ident):
        _exiger_modifier(request)
        session = _session(pk, verrouiller=True)
        if not session or not str(ident).isdigit():
            return None, None, _erreur("introuvable", 404)
        animation = session.animations.filter(pk=int(ident)).first()
        if not animation:
            return None, None, _erreur("introuvable", 404)
        if not _droits(session, [])[0]["animateurs"]:
            return None, None, _bloque("animateurs")
        return session, animation, None

    def patch(self, request, pk, ident):
        corps = request.data if isinstance(request.data, dict) else {}
        with transaction.atomic():
            session, animation, erreur = self._trouver(request, pk, ident)
            if erreur:
                return erreur
            changements = []
            if "formateurId" in corps:
                fid = _texte(corps["formateurId"], LIMITE_COMPTE)
                if not _formateur_valide(fid):
                    return _erreur("compte formateur inconnu", 400)
                if fid != animation.formateur_id:
                    refus = _auteur_protege(session, animation)
                    if refus:
                        return refus
                    noms = {f["id"]: f["nom"] for f in _formateurs()}
                    changements.append({"champ": f"compte de {animation.nom_fichier}",
                                        "avant": noms.get(animation.formateur_id, animation.formateur_id),
                                        "apres": noms.get(fid, fid)})
                    animation.formateur_id = fid
            if "externe" in corps:
                if not isinstance(corps["externe"], bool):
                    return _erreur("« externe » doit être vrai ou faux", 400)
                if corps["externe"] != animation.externe:
                    changements.append({"champ": f"externe ({animation.nom_fichier})",
                                        "avant": animation.externe, "apres": corps["externe"]})
                    animation.externe = corps["externe"]
            if changements:
                animation.save()
                _tracer(request, session, changements)
        return Response(etat(_session(pk)))

    def delete(self, request, pk, ident):
        with transaction.atomic():
            session, animation, erreur = self._trouver(request, pk, ident)
            if erreur:
                return erreur
            refus = _auteur_protege(session, animation)
            if refus:
                return refus
            nom = animation.nom_fichier
            animation.delete()
            _tracer(request, session, [{"champ": "animateur", "avant": nom, "apres": ""}])
        return Response(etat(_session(pk)))


class Stagiaires(APIView):
    """POST : inscrit un stagiaire `{nom, prenom, pays}`."""

    def post(self, request, pk):
        _exiger_modifier(request)
        corps = request.data if isinstance(request.data, dict) else {}
        nom = imp.nom_affiche(_texte(corps.get("nom"), imp.LIMITES["nom"]))
        prenom = imp.prenom_affiche(_texte(corps.get("prenom"), imp.LIMITES["prenom"]))
        pays = imp.pays_normalise(_texte(corps.get("pays"), imp.LIMITES["pays"]))[0]
        if not nom:
            return _erreur("nom manquant", 400)
        with transaction.atomic():
            session = _session(pk, verrouiller=True)
            if not session:
                return _erreur("introuvable", 404)
            cle = imp.cle_stagiaire(nom, prenom, pays)
            try:
                with transaction.atomic():
                    stagiaire = Stagiaire.objects.filter(cle=cle).first() \
                        or Stagiaire.objects.create(cle=cle, nom=nom, prenom=prenom, pays=pays)
                    if Inscription.objects.filter(session=session, stagiaire=stagiaire).exists():
                        return _erreur("ce stagiaire est déjà inscrit", 409, "doublon")
                    Inscription.objects.create(session=session, stagiaire=stagiaire)
            except IntegrityError:  # meme stagiaire cree au meme instant ailleurs
                return _erreur("ce stagiaire vient d'être créé ailleurs : réessayez", 409, "doublon")
            _tracer(request, session, [{"champ": "stagiaire", "avant": "", "apres": f"{nom} {prenom}".strip()}])
        return Response(etat(_session(pk)), status=201)


class Inscrit(APIView):
    """PATCH `{absent}` : marque absent ou present ; DELETE : retire s'il n'est cite nulle part."""

    def _trouver(self, request, pk, insc_id):
        _exiger_modifier(request)
        session = _session(pk, verrouiller=True)
        if not session or not str(insc_id).isdigit():
            return None, None, _erreur("introuvable", 404)
        inscription = Inscription.objects.filter(session=session, pk=int(insc_id)) \
            .select_related("stagiaire").first()
        if not inscription:
            return None, None, _erreur("introuvable", 404)
        return session, inscription, None

    def patch(self, request, pk, insc_id):
        absent = request.data.get("absent") if isinstance(request.data, dict) else None
        if not isinstance(absent, bool):
            _exiger_modifier(request)
            return _erreur("« absent » doit être vrai ou faux", 400)
        with transaction.atomic():
            session, inscription, erreur = self._trouver(request, pk, insc_id)
            if erreur:
                return erreur
            if inscription.absent != absent:
                inscription.absent = absent
                inscription.save(update_fields=["absent"])
                s = inscription.stagiaire
                _tracer(request, session, [{"champ": f"absent ({s.nom} {s.prenom})".replace(" )", ")"),
                                            "avant": not absent, "apres": absent}])
        return Response(etat(_session(pk)))

    def delete(self, request, pk, insc_id):
        with transaction.atomic():
            session, inscription, erreur = self._trouver(request, pk, insc_id)
            if erreur:
                return erreur
            if str(inscription.pk) in _cites(session, _brouillons(session)):
                return _erreur("stagiaire cité par un compte rendu ou un appel : marquez-le absent",
                               409, "cite")
            s = inscription.stagiaire
            inscription.delete()
            if not s.inscriptions.exists():
                s.delete()  # ajoute par erreur : pas de fiche orpheline
            _tracer(request, session, [{"champ": "stagiaire", "avant": f"{s.nom} {s.prenom}".strip(), "apres": ""}])
        return Response(etat(_session(pk)))
