"""Production du rapport en tache de fond.

Un rapport complet demande 40 s a plus d'une minute sans qu'un octet ne
parte : des postes formateurs (antivirus, pare-feu, proxy) coupent une
requete restee aussi longtemps muette. La production se lance, le portail
suit son etat par des requetes courtes, puis telecharge le fichier.
"""
import logging
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor

from django.db import connection

from . import erreurs
from .models import TacheRapport

journal = logging.getLogger(__name__)

DUREE_TACHE = 3600  # comme les fichiers de rapport, effaces apres une heure

# Deux rapports a la fois au plus : chacun occupe LibreOffice et la
# memoire ; les suivants attendent leur tour, toujours « en cours ».
_FILS = ThreadPoolExecutor(max_workers=2, thread_name_prefix="rapport")


def lancer_en_fond(fonction, *args):
    """Execute `fonction` dans un fil ; sa connexion a la base est refermee a la fin."""
    def executer():
        try:
            fonction(*args)
        finally:
            connection.close()
    _FILS.submit(executer)


# La file d'attente est bornee : sans plafond, un seul compte pourrait
# empiler des centaines de rendus et bloquer tous les autres formateurs.
PAR_UTILISATEUR = 2
EN_COURS_MAX = 10
_VERROU = threading.Lock()


class FileEncombree(Exception):
    """Trop de rapports deja en cours : la demande est refusee (429)."""


def creer(owner, format_):
    """Une nouvelle tache en cours ; les taches de plus d'une heure sont oubliees.
    Refuse (`FileEncombree`) au-dela de `PAR_UTILISATEUR` taches en cours pour
    ce compte ou de `EN_COURS_MAX` en tout."""
    with _VERROU:
        limite = time.time() - DUREE_TACHE
        TacheRapport.objects.filter(debut__lt=limite).delete()
        en_cours = TacheRapport.objects.filter(etat="en_cours", debut__gte=limite)
        if en_cours.filter(owner=owner).count() >= PAR_UTILISATEUR:
            raise FileEncombree("deux rapports sont déjà en cours : attendez qu'ils soient prêts")
        if en_cours.count() >= EN_COURS_MAX:
            raise FileEncombree("trop de rapports en cours, réessayez dans quelques minutes")
        return TacheRapport.objects.create(id=uuid.uuid4().hex, owner=owner, format=format_,
                                           etat="en_cours", debut=time.time())


def produire(ident, rapport, pages, format_):
    """Produit le rapport et note le resultat ; `rapport` vient de `rendu/service.py`."""
    try:
        resultat = {"etat": "pret", "chemin": str(rapport(pages, format_))}
    except Exception:  # noqa: BLE001 — le portail affiche l'echec
        # La cause reste dans le journal du service : le portail n'en
        # montre qu'un message generique.
        journal.exception("rapport %s en echec", ident)
        tache = TacheRapport.objects.filter(id=ident).first()
        erreurs.noter("service", "rapport en tache de fond", "production du rapport impossible",
                      owner=tache.owner if tache else "",
                      contexte={"tache": ident, "format": format_,
                                "diapos": [p.get("diapo") for p in pages]})
        resultat = {"etat": "echec", "erreur": "production du rapport impossible"}
    TacheRapport.objects.filter(id=ident).update(**resultat)


def etat(tache):
    """L'etat d'une tache ; une tache restee en cours au-dela d'une heure a echoue
    (le fil a disparu avec un redemarrage du service)."""
    if tache.etat == "en_cours" and tache.debut < time.time() - DUREE_TACHE:
        tache.etat, tache.erreur = "echec", "production interrompue"
        tache.save(update_fields=["etat", "erreur"])
    return tache.etat


def abandonner_interrompues():
    """Au demarrage du service : les taches encore « en cours » ont perdu leur
    fil avec l'ancien processus. Elles passent en echec tout de suite, au lieu
    d'occuper la file une heure (revue securite P2-6).

    Appelee par `config/wsgi.py` (le service web, un seul processus), jamais a
    l'initialisation de Django : une commande `manage.py` lancee a cote du
    service ferait echouer des rapports bien vivants."""
    try:
        n = TacheRapport.objects.filter(etat="en_cours").update(
            etat="echec", erreur="production interrompue")
    except Exception:  # noqa: BLE001 — base pas encore prete : etat() s'en chargera
        journal.warning("taches interrompues non relevees", exc_info=True)
        return 0
    if n:
        journal.info("%s tache(s) interrompue(s) par le redemarrage", n)
    return n
