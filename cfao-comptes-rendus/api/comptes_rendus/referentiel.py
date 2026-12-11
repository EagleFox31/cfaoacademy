"""Referentiel des formations : sessions, stagiaires, import du fichier Excel.

Ce module ne decide d'aucun droit : chaque route demande au PDP Cerbos
(`session_formation` pour les sessions, `referentiel` pour l'import), session
par session pour les lectures. Le portail ne voit que ce que le PDP autorise.
"""
import io
import math
from datetime import date, timedelta

from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from core.authz import cerbos

from . import import_referentiel, planning
from .assiduite import assiduites
from .models import Brouillon, Formation, Inscription
from .models import Session as SessionFormation

SESSION = "session_formation"
REFERENTIEL = "referentiel"

TAILLE_MAX = 10 * 1024 * 1024
JOURS_MAX = import_referentiel.JOURS_MAX


class StagiaireHorsSession(ValueError):
    """Le brouillon cite un stagiaire qui n'est pas inscrit a la session."""


# ── Autorisation ───────────────────────────────────────────────────────

def _permis_lot(request, kind, elements, action):
    """{id: autorise} pour des `(id, attributs)` : une requete par lot au PDP."""
    # Via le module : le PDP reste substituable dans les tests.
    return cerbos.check_resources(
        request.user.to_cerbos(),
        [{"kind": kind, "id": ident, "attr": attr} for ident, attr in elements], action)


def _permis_actions(request, kind, elements, actions):
    """{id: {action: autorise}} : toutes les actions dans la meme demande au PDP."""
    return cerbos.check_resources_actions(
        request.user.to_cerbos(),
        [{"kind": kind, "id": ident, "attr": attr} for ident, attr in elements], actions)


def _permis(request, kind, ident, action, **attr):
    return _permis_lot(request, kind, [(ident, attr)], action).get(str(ident or "_new"), False)


def _exiger(request, kind, ident, action, **attr):
    if not _permis(request, kind, ident, action, **attr):
        raise PermissionDenied(f"Action '{action}' non autorisée sur cette ressource.")


def formateurs_ids(session):
    return [a.formateur_id for a in session.animations.all() if a.formateur_id]


def peut_lire(request, session):
    return _permis(request, SESSION, str(session.pk), "read", formateurs=formateurs_ids(session))


def peut_rediger(request, session):
    return _permis(request, SESSION, str(session.pk), "rediger", formateurs=formateurs_ids(session))


def _erreur(message, code, motif=None):
    """Refus simple ; `motif` est le code lu par l'ecran (son message a lui)."""
    return Response({"erreur": message, **({"code": motif} if motif else {})}, status=code)


# ── Avancement du compte rendu (fonctions pures) ───────────────────────

def _rempli(valeur):
    return bool(str(valeur if valeur is not None else "").strip())


def _presents(contenu):
    participants = contenu.get("participants")
    return [p for p in participants if isinstance(p, dict) and p.get("present") is not False] \
        if isinstance(participants, list) else []


def _textes(contenu):
    textes = contenu.get("textes")
    return textes if isinstance(textes, dict) else {}


# Temps estime de chaque element, en minutes (etude referentiel §7, decide
# le 06/11) : le % suit la charge reelle du formateur et s'adapte au nombre
# de jours et de presents. A ajuster apres la recette sur des durees mesurees.
# Les informations de session viennent toutes de l'import : rien a compter.
TEMPS = {
    "objectifs": 10, "photos_objectifs": 3,
    "journee": 10, "photos_journee": 2,
    "note": 0.5, "commentaire": 2,
    "appreciation": 5, "bilan": 10,
}
BAREMES = {"entreeTheorique": 30, "sortieTheorique": 30, "sortiePratique": 20}
COLONNES_NOTES = (("entreeBrut", "entreeTheorique"), ("sortieTheoBrut", "sortieTheorique"),
                  ("sortiePratBrut", "sortiePratique"))


def _lignes(valeur):
    return isinstance(valeur, list) and any(_rempli(v) for v in valeur)


def _photos(contenu, rubrique):
    photos = contenu.get("photos")
    return isinstance(photos, dict) and isinstance(photos.get(rubrique), list) and bool(photos[rubrique])


def _bareme_valide(v):
    """Un nombre fini et positif ; ni booleen, ni texte (« 1e1 »), ni infini."""
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and v > 0


def _baremes(contenu):
    """Les baremes des seules colonnes connues ; une valeur douteuse cede au bareme par defaut."""
    if contenu.get("notesEnPourcentage"):
        return {cle: 100 for cle in BAREMES}
    propres = contenu.get("baremes")
    propres = propres if isinstance(propres, dict) else {}
    return {cle: propres[cle] if _bareme_valide(propres.get(cle)) else defaut
            for cle, defaut in BAREMES.items()}


def _note_valide(brut, maximum):
    """Saisie et lisible comme l'ecran (virgule francaise), entre 0 et le bareme."""
    s = str(brut if brut is not None else "").strip().replace(",", ".")
    try:
        n = float(s)
    except ValueError:
        return False
    return n == n and 0 <= n <= maximum


def _notes_valides(contenu, p):
    """Nombre de notes valides d'un present, sur trois. En certification,
    les notes des modules en tiennent lieu : toutes ou rien."""
    if contenu.get("type") == "certification":
        return 3 if any(_rempli(v) for v in (p.get("notesModules") or {}).values()) else 0
    baremes = _baremes(contenu)
    return sum(_note_valide(p.get(champ), baremes.get(bareme, 100)) for champ, bareme in COLONNES_NOTES)


def _objectifs_saisis(contenu):
    objectifs = contenu.get("objectifs")
    if isinstance(objectifs, list):
        return any(isinstance(o, dict) and _rempli(o.get("texte")) for o in objectifs)
    return _rempli(_textes(contenu).get("objectifs.objectifs"))


def _journee_saisie(contenu, i):
    """Une journee est faite quand sa page l'est : thematiques, points forts
    et points d'amelioration (la regle du sommaire). Les anciens brouillons
    ecrivaient la journee en texte libre : un texte suffit alors."""
    jours = contenu.get("jours")
    j = jours.get(str(i)) if isinstance(jours, dict) else None
    if isinstance(j, dict):
        return all(_lignes(j.get(k)) for k in ("thematiques", "forts", "ameliorations"))
    return any(_rempli(v) for k, v in _textes(contenu).items() if k.startswith(f"jour-{i}."))


def _nombre_de_jours(contenu, jours=None):
    if jours:
        return jours
    nb = contenu.get("nbJours")
    if isinstance(nb, int) and not isinstance(nb, bool) and nb > 0:
        return min(nb, JOURS_MAX)
    return 1


def _appreciation_saisie(contenu):
    presents = _presents(contenu)
    reponses = contenu.get("satisfaction")
    if not presents or not isinstance(reponses, dict):
        return False
    return all(isinstance(reponses.get(str(p.get("id"))), dict)
               and any(_rempli(v) for v in reponses[str(p.get("id"))].values())
               for p in presents)


def _bilan_saisi(contenu):
    return any(_rempli(v) for k, v in _textes(contenu).items()
               if k.startswith("bilan.") and k != "bilan.forme")


def _retenue(contenu, partie):
    """La partie figure-t-elle au document ? Comme l'ecran (`partieRetenue`) :
    retenue sauf choix contraire du formateur a l'etape « structure »."""
    parties = contenu.get("parties")
    choix = parties.get(partie) if isinstance(parties, dict) else None
    return True if choix is None else bool(choix)


def temps_estime(contenu, jours=None):
    """(minutes faites, minutes attendues) du compte rendu. Une partie ecartee
    a l'etape « structure » ne compte pas : le document ne la contient pas."""
    presents = _presents(contenu)
    nb_jours = _nombre_de_jours(contenu, jours)
    textes = _textes(contenu)
    r = {p: _retenue(contenu, p) for p in ("objectifs", "deroule", "resultats", "bilan", "fiches")}
    # Les notes nourrissent les resultats du groupe et les fiches : il suffit d'une des deux.
    notes = r["resultats"] or r["fiches"]
    t = {"objectifs": TEMPS["objectifs"] * r["objectifs"], "photos_objectifs": TEMPS["photos_objectifs"] * r["objectifs"],
         "journee": TEMPS["journee"] * r["deroule"], "photos_journee": TEMPS["photos_journee"] * r["deroule"],
         "note": TEMPS["note"] * notes, "commentaire": TEMPS["commentaire"] * r["fiches"],
         "appreciation": TEMPS["appreciation"] * r["resultats"], "bilan": TEMPS["bilan"] * r["bilan"]}
    attendu = (t["objectifs"] + t["photos_objectifs"] + nb_jours * (t["journee"] + t["photos_journee"])
               + len(presents) * (3 * t["note"] + t["commentaire"]) + t["appreciation"] + t["bilan"])
    fait = (t["objectifs"] * _objectifs_saisis(contenu)
            + t["photos_objectifs"] * _photos(contenu, "objectifs")
            + sum(t["journee"] * _journee_saisie(contenu, i) + t["photos_journee"] * _photos(contenu, f"jour-{i}")
                  for i in range(1, nb_jours + 1))
            + sum(t["note"] * _notes_valides(contenu, p)
                  + t["commentaire"] * _rempli(textes.get(f"fiche-{p.get('id')}.appreciation"))
                  for p in presents)
            + t["appreciation"] * _appreciation_saisie(contenu)
            + t["bilan"] * _bilan_saisi(contenu))
    return fait, attendu


def jours_retenus(session):
    """Duree de la session pour le compte rendu : ses jours ouvres (week-ends
    exclus, comme l'ecran), un au moins, bornes a `JOURS_MAX`.

    Une session importee trop longue (anomalie `session_trop_longue`) est
    gardee telle quelle ; son compte rendu, lui, n'a jamais plus de `JOURS_MAX` journees."""
    ouvres = sum(1 for k in range(session.jours)
                 if (session.debut + timedelta(days=k)).weekday() < 5)
    return min(max(1, ouvres), JOURS_MAX)


def completion(contenu, jours=None):
    """Temps des elements remplis sur le temps total estime, en % entier.
    100 seulement quand tout est fait : un reste minime ne s'arrondit pas a 100."""
    if not isinstance(contenu, dict):
        return 0
    fait, attendu = temps_estime(contenu, jours)
    if not attendu or fait >= attendu:
        return 100
    return min(99, round(100 * fait / attendu))


def statut(avancement, valide, debut, aujourdhui=None):
    """a_venir, a_rediger, en_cours ou termine, d'apres le brouillon le plus avance.

    Sans brouillon, le compte rendu est a rediger des le premier jour de la
    session (D17 de la maquette basse fidelite v6, cf. docs/DECISIONS.md du
    04/12/2026), et non plus a partir de sa fin.

    Termine des que le compte rendu a ete produit complet (`termineLe`, pose par
    l'ecran quand plus aucune page n'est a remplir) : l'ecran fait foi, le % reste
    une indication (decision B2 du 30/11/2026)."""
    aujourdhui = aujourdhui or date.today()
    if valide:
        return "termine"
    if avancement > 0:
        return "en_cours"
    return "a_rediger" if debut <= aujourdhui else "a_venir"


def _avancement_des_sessions(sessions):
    """{pk: (completion, valide)} d'apres les brouillons de tous les proprietaires."""
    idents = {str(s.pk): s for s in sessions}
    meilleur = {}
    if idents:
        for b in Brouillon.objects.filter(contenu__sessionId__in=list(idents)):
            contenu = b.contenu if isinstance(b.contenu, dict) else {}
            cle = str(contenu.get("sessionId"))
            if cle not in idents:
                continue
            c = completion(contenu, jours_retenus(idents[cle]))
            valide = bool(contenu.get("termineLe"))
            # Un compte rendu termine l'emporte sur un brouillon plus rempli.
            if cle not in meilleur or (valide, c) > meilleur[cle][::-1]:
                meilleur[cle] = (c, valide)
    return meilleur


# ── Forme JSON d'une session ───────────────────────────────────────────

def _participants(session, assiduite=None):
    """Les stagiaires de la session ; `assiduite` : {inscription_id: assiduité} déjà calculée, sinon lue ici."""
    if assiduite is None:
        assiduite = assiduites([session])[session.pk]
    inscriptions = sorted(session.inscriptions.all(),
                          key=lambda i: (i.stagiaire.nom, i.stagiaire.prenom, i.pk))
    return [{"id": str(i.pk), "nom": i.stagiaire.nom, "prenom": i.stagiaire.prenom,
             "pays": i.stagiaire.pays, "absent": i.absent, "present": not i.absent,
             "assiduite": assiduite.get(i.pk)}
            for i in inscriptions]


def session_json(session, avancement=None, aujourdhui=None, assiduite=None):
    """`assiduite` : {inscription_id: assiduité} de la session, calculée une fois pour toute une liste."""
    formation = session.formation
    c, valide = avancement or (0, False)
    animations = list(session.animations.all())
    return {
        "id": str(session.pk),
        "codeSession": session.numero,
        "codeFormation": formation.code if formation else "",
        "moduleFormation": (formation.libelle if formation and formation.libelle else session.libelle_fichier),
        "marque": formation.marque if formation else "",
        "paysHote": session.pays,
        "lieu": session.lieu,
        "debut": session.debut.isoformat(),
        "fin": session.fin.isoformat(),
        "nbJours": jours_retenus(session),
        "formateur": ", ".join(a.nom_fichier for a in animations),
        "formateurs": [{"nom": a.nom_fichier, "id": a.formateur_id, "externe": a.externe} for a in animations],
        "seuil": formation.seuil if formation else 70,
        "statut": statut(c, valide, session.debut, aujourdhui),
        "completion": c,
        "participants": _participants(session, assiduite),
        # « planning » : formation, dates, lieu et animateurs viennent du planning.
        "source": session.source,
    }


def _sessions():
    return SessionFormation.objects.select_related("formation") \
        .prefetch_related("animations", "inscriptions__stagiaire")


# ── Routes ─────────────────────────────────────────────────────────────

def _correspond(session, q, pays, formateur):
    n = import_referentiel.normaliser
    f = session.formation
    if q:
        texte = n(" ".join([session.numero, session.lieu, session.libelle_fichier,
                            f.code if f else "", f.libelle if f else "",
                            " ".join(a.nom_fichier for a in session.animations.all())]))
        if n(q) not in texte:
            return False
    if pays and n(session.pays) != n(import_referentiel.pays_normalise(pays)[0]):
        return False
    if formateur:
        cible = n(formateur)
        if not any(a.formateur_id == formateur or cible in n(a.nom_fichier) for a in session.animations.all()):
            return False
    return True


def _mois_valide(mois):
    return len(mois) == 7 and mois[4] == "-" and mois[:4].isdigit() and mois[5:].isdigit() \
        and 1 <= int(mois[5:]) <= 12 and 1 <= int(mois[:4]) <= 9998


class SessionsListe(APIView):
    def get(self, request):
        _exiger(request, SESSION, "*", "list")
        planning.rafraichir_si_du()  # copie du planning ; servie telle quelle s'il ne repond pas
        p = request.query_params
        mois = p.get("mois", "").strip()
        if mois and not _mois_valide(mois):
            return _erreur("mois invalide (AAAA-MM attendu)", 400)
        marque = p.get("marque", "").strip()
        sessions = _sessions()
        if marque:
            # Sans accents ni casse (Citroen = Citroën), en SQL sur les marques connues.
            n = import_referentiel.normaliser
            connues = Formation.objects.values_list("marque", flat=True).distinct()
            sessions = sessions.filter(formation__marque__in=[m for m in connues if n(m) == n(marque)])
        if mois:
            premier = date(int(mois[:4]), int(mois[5:7]), 1)
            suivant = date(premier.year + (premier.month == 12), premier.month % 12 + 1, 1)
            sessions = sessions.filter(debut__lt=suivant, fin__gte=premier)
        filtres = (p.get("q", "").strip(), p.get("pays", "").strip(), p.get("formateur", "").strip())
        # Le filtre reduit d'abord la liste ; le PDP tranche ensuite, toutes les
        # sessions retenues dans une seule demande (par lots).
        candidates = [s for s in sessions if _correspond(s, *filtres)]
        # Lire n'est pas rediger : l'ecran ne propose que les sessions animees.
        # Les deux droits sont tranches dans la meme demande.
        droits = _permis_actions(request, SESSION,
                                 [(str(s.pk), {"formateurs": formateurs_ids(s)}) for s in candidates],
                                 ("read", "rediger"))
        visibles = [s for s in candidates if droits.get(str(s.pk), {}).get("read")]
        avancement = _avancement_des_sessions(visibles)
        assiduite = assiduites(visibles)
        return Response({"sessions": [{**session_json(s, avancement.get(str(s.pk)), assiduite=assiduite[s.pk]),
                                       "peutRediger": bool(droits.get(str(s.pk), {}).get("rediger"))}
                                      for s in visibles]})


def _session_visible(request, pk):
    """(session, None) si lisible ; (None, reponse d'erreur) sinon."""
    if not str(pk).isdigit():
        return None, _erreur("introuvable", 404)
    session = _sessions().filter(pk=int(pk)).first()
    if not session:
        return None, _erreur("introuvable", 404)
    if not peut_lire(request, session):
        raise PermissionDenied("Action 'read' non autorisée sur cette ressource.")
    return session, None


class SessionDetail(APIView):
    def get(self, request, pk):
        session, erreur = _session_visible(request, pk)
        if erreur:
            return erreur
        return Response(session_json(session, _avancement_des_sessions([session]).get(str(session.pk))))


class InscriptionAbsence(APIView):
    def patch(self, request, pk, insc_id):
        if not str(pk).isdigit() or not str(insc_id).isdigit():
            return _erreur("introuvable", 404)
        session = _sessions().filter(pk=int(pk)).first()
        if not session:
            return _erreur("introuvable", 404)
        _exiger(request, SESSION, str(session.pk), "marquer_absent", formateurs=formateurs_ids(session))
        absent = request.data.get("absent") if isinstance(request.data, dict) else None
        if not isinstance(absent, bool):
            return _erreur("« absent » doit être vrai ou faux", 400)
        inscription = Inscription.objects.filter(session=session, pk=int(insc_id)) \
            .select_related("stagiaire").first()
        if not inscription:
            return _erreur("introuvable", 404)
        inscription.absent = absent
        inscription.save(update_fields=["absent"])
        s = inscription.stagiaire
        return Response({"id": str(inscription.pk), "nom": s.nom, "prenom": s.prenom, "pays": s.pays,
                         "absent": absent, "present": not absent})


class ReferentielEtat(APIView):
    def get(self, request):
        _exiger(request, SESSION, "*", "list")
        # Planning branche : il fait foi, la liste (meme vide) remplace les
        # sessions d'essai, et la copie part des la premiere visite.
        planning.rafraichir_si_du()
        return Response({"vide": not (planning.configure() or SessionFormation.objects.exists())})


class ReferentielImport(APIView):
    parser_classes = [MultiPartParser]

    def post(self, request):
        _exiger(request, REFERENTIEL, "*", "importer")
        fichier = request.FILES.get("fichier")
        if fichier is None:
            return _erreur("fichier manquant", 400)
        if fichier.size > TAILLE_MAX:
            return _erreur("fichier trop volumineux (10 Mo au plus)", 413)
        try:
            lignes = import_referentiel.lire(io.BytesIO(fichier.read()))
        except import_referentiel.FichierInvalide as e:
            return _erreur(str(e), 400)
        nom = str(fichier.name or "")[:255]
        if request.data.get("appliquer") == "1":
            rapport = import_referentiel.appliquer(lignes, auteur=request.user.id, nom_fichier=nom)
        else:
            rapport = import_referentiel.analyser(lignes, nom_fichier=nom)
        return Response(rapport)


# ── Brouillon lie a une session du référentiel ─────────────────────────

def session_liee(contenu):
    """La session du référentiel dont le brouillon porte l'identifiant, sinon None.

    Les saisies manuelles (`manuel-...`) et les sessions d'essai ne sont pas liees."""
    ident = str(contenu.get("sessionId") or "") if isinstance(contenu, dict) else ""
    if not (ident.isascii() and ident.isdigit()):
        return None
    return _sessions().filter(pk=int(ident)).first()


def referentiel_impose(existant):
    """Vrai si le brouillon doit se rattacher a une session du référentiel.

    Referentiel vide : saisie libre. Sinon, un brouillon nouveau ou deja lie
    doit rester lie ; un ancien brouillon non lie (cree avant le referentiel) reste libre."""
    if not SessionFormation.objects.exists():
        return False
    return existant is None or session_liee(existant.contenu) is not None


def _aligner_sur_appel(ligne, assiduite):
    """Presence et assiduite d'un participant d'apres l'appel ; sans jour releve, la presence reste telle quelle."""
    if assiduite and assiduite["jours"]:
        ligne["present"] = assiduite["presences"] > 0
        ligne["assiduite"] = dict(assiduite)
    else:
        ligne.pop("assiduite", None)


def reimposer(contenu, session):
    """Le contenu du brouillon, avec les donnees du referentiel reimposees.

    Le serveur fait foi pour la formation, les dates, le lieu, le nombre de
    journees (celui de la session, `JOURS_MAX` au plus) et l'identite des
    stagiaires ; notes, appreciations et textes restent ceux du formateur, ainsi que la
    presence, sauf si l'appel a releve le stagiaire : la presence est alors
    celle de l'appel (au moins une presence) et l'assiduite est reportee.
    Le seuil et le type de compte rendu ne sont pas reimposes : le referentiel
    ne fait que les preremplir, le formateur peut les changer.
    Leve `StagiaireHorsSession` si un participant n'est pas inscrit.
    """
    norm = import_referentiel.normaliser
    formation = session.formation
    sortie = dict(contenu)
    sortie.update({
        "codeFormation": formation.code if formation else "",
        "intitule": (formation.libelle if formation and formation.libelle else session.libelle_fichier),
        "marque": formation.marque if formation else "",
        "debut": session.debut.isoformat(),
        "fin": session.fin.isoformat(),
        "lieu": session.lieu,
        "pays": session.pays,
        "nbJours": jours_retenus(session),
        "numeroSession": session.numero,
    })
    participants = contenu.get("participants", [])
    if not isinstance(participants, list):
        raise StagiaireHorsSession("participants invalides")

    inscriptions = list(session.inscriptions.all())
    assiduite = assiduites([session])[session.pk]
    par_id = {str(i.pk): i for i in inscriptions}
    par_nom = {}
    for i in inscriptions:
        par_nom.setdefault((norm(i.stagiaire.nom), norm(i.stagiaire.prenom)), []).append(i)

    vus, resultat = set(), []
    for p in participants:
        if not isinstance(p, dict):
            raise StagiaireHorsSession("stagiaire hors session")
        inscription = par_id.get(str(p.get("id")))
        if inscription is None:
            candidats = par_nom.get((norm(p.get("nom")), norm(p.get("prenom"))), [])
            inscription = candidats[0] if len(candidats) == 1 else None
        if inscription is None:
            raise StagiaireHorsSession("stagiaire hors session")
        if inscription.pk in vus:
            raise StagiaireHorsSession("stagiaire en double")
        vus.add(inscription.pk)
        s = inscription.stagiaire
        ligne = {**p, "id": p.get("id") if _rempli(p.get("id")) else str(inscription.pk),
                 "nom": s.nom, "prenom": s.prenom, "pays": s.pays}
        _aligner_sur_appel(ligne, assiduite.get(inscription.pk))
        resultat.append(ligne)
    for i in inscriptions:
        if i.pk not in vus:
            ligne = {"id": str(i.pk), "nom": i.stagiaire.nom, "prenom": i.stagiaire.prenom,
                     "pays": i.stagiaire.pays, "present": not i.absent,
                     "entreeBrut": "", "sortieTheoBrut": "", "sortiePratBrut": "",
                     "appreciation": ""}
            _aligner_sur_appel(ligne, assiduite.get(i.pk))
            resultat.append(ligne)
    sortie["participants"] = resultat
    return sortie
