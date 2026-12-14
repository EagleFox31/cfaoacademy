"""Mots de passe des formateurs (mode `local`).

Le mode `local` sert le portail sur le reseau interne, sans Keycloak :
chaque compte a un mot de passe dont seule l'empreinte est gardee, dans
une base SQLite hors depot (`COMPTES_LOCAUX`, table `comptes`). La colonne
`profil` porte son `origine` (D4) : `ecran`, un compte cree par
l'administration, profil complet ; `fichier`, les seules retouches (roles,
nom) d'un compte de `PROFILS_LOCAUX`, valables tant que sa ligne du fichier
ne change pas (`base`) ; retire du fichier, le compte disparait. Une ligne
sans origine ne donne aucun profil, mais son etat `actif` vaut. Un compte
desactive (`actif` a 0) ne se connecte plus ; aucun compte n'est supprime.
Chaque ecriture de l'administration et sa trace (table `traces`, jamais un
mot de passe) passent dans une meme transaction.

L'empreinte suit le format de Werkzeug (`scrypt:n:r:p$sel$hex`) : les
comptes du service precedent gardent leur mot de passe.

Apres cinq echecs, un identifiant attend une minute avant de reessayer.
"""
import hashlib
import hmac
import json
import secrets
import sqlite3
import string
import threading
import time
from contextlib import closing, contextmanager

from django.conf import settings

ECHECS_MAX, ATTENTE = 5, 60
LONGUEUR_MIN = 12  # ASVS 2.1.1 ; les mots de passe tires en font 14
_N, _R, _P = 32768, 8, 1
# Une empreinte de reference : un identifiant inconnu coute le meme calcul
# qu'un mauvais mot de passe, sa reponse ne le trahit pas.
_FACTICE = "scrypt:32768:8:1$facticefactice00$" + "0" * 128

_verrou = threading.Lock()
_echecs = {}


class TropDEssais(Exception):
    """L'identifiant a ete refuse trop souvent : il attend."""


class Existe(Exception):
    """L'identifiant a deja une ligne dans la base des comptes."""


class Refus(Exception):
    """Le controle d'une ecriture l'a refusee ; rien n'est ecrit."""


_prets = set()
_verrou_base = threading.Lock()


def _base():
    cx = sqlite3.connect(settings.COMPTES_LOCAUX)
    if settings.COMPTES_LOCAUX not in _prets:
        # Une seule mise a niveau a la fois dans ce processus ; entre
        # processus, l'ajout deja fait par un autre est reconnu.
        with _verrou_base:
            if settings.COMPTES_LOCAUX not in _prets:
                cx.execute("CREATE TABLE IF NOT EXISTS comptes ("
                           " identifiant TEXT PRIMARY KEY, empreinte TEXT NOT NULL, profil TEXT NOT NULL)")
                # Bases plus anciennes : les colonnes s'ajoutent (chaque compte
                # reste actif ; generation 0 garde les sessions ouvertes).
                for colonne, defaut in (("actif", 1), ("generation", 0)):
                    if colonne in {c[1] for c in cx.execute("PRAGMA table_info(comptes)")}:
                        continue
                    try:
                        cx.execute(f"ALTER TABLE comptes ADD COLUMN {colonne} INTEGER NOT NULL DEFAULT {defaut}")
                    except sqlite3.OperationalError:
                        # Un autre processus vient de l'ajouter : le verrou ne vaut que pour celui-ci.
                        if colonne not in {c[1] for c in cx.execute("PRAGMA table_info(comptes)")}:
                            raise
                # Sessions fermees une a une (deconnexion d'un appareil),
                # gardees jusqu'a l'expiration de leur cookie.
                cx.execute("CREATE TABLE IF NOT EXISTS sessions_fermees ("
                           " sid TEXT PRIMARY KEY, expire REAL NOT NULL)")
                cx.execute("CREATE TABLE IF NOT EXISTS traces ("
                           " le TEXT NOT NULL, auteur TEXT NOT NULL, action TEXT NOT NULL, cible TEXT NOT NULL)")
                cx.commit()
                _prets.add(settings.COMPTES_LOCAUX)
    return cx


@contextmanager
def _transaction():
    """Une ecriture seule a la fois (`BEGIN IMMEDIATE`) : tout ou rien."""
    with closing(_base()) as cx:
        cx.isolation_level = None
        cx.execute("BEGIN IMMEDIATE")
        try:
            yield cx
        except BaseException:
            cx.execute("ROLLBACK")
            raise
        cx.execute("COMMIT")


def _maintenant():
    from datetime import datetime, timezone
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _tracer(cx, auteur, actions, cible):
    for action in actions:
        cx.execute("INSERT INTO traces (le, auteur, action, cible) VALUES (?, ?, ?, ?)",
                   (_maintenant(), auteur, action, cible))


def _scrypt(mot_de_passe, sel, n, r, p):
    return hashlib.scrypt(mot_de_passe.encode(), salt=sel.encode(), n=n, r=r, p=p,
                          maxmem=132 * n * r * p).hex()


def empreinter(mot_de_passe):
    sel = "".join(secrets.choice(string.ascii_letters + string.digits) for _ in range(16))
    return f"scrypt:{_N}:{_R}:{_P}${sel}${_scrypt(mot_de_passe, sel, _N, _R, _P)}"


def correspond(empreinte, mot_de_passe):
    try:
        methode, sel, attendu = empreinte.split("$", 2)
        nom, n, r, p = methode.split(":")
        if nom != "scrypt":
            return False
        calcule = _scrypt(mot_de_passe, sel, int(n), int(r), int(p))
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(calcule, attendu)


def verifier(identifiant, mot_de_passe):
    """True si le mot de passe est celui du compte.

    Leve TropDEssais tant qu'un identifiant trop souvent refuse attend.
    """
    identifiant = (identifiant or "").strip().lower()
    maintenant = time.time()
    with _verrou:
        # Un identifiant sans essai depuis une minute repart de zero : la
        # table ne grossit pas avec les identifiants essayes.
        for ancien in [k for k, (_, le) in _echecs.items() if maintenant - le >= ATTENTE]:
            del _echecs[ancien]
        n, _ = _echecs.get(identifiant, (0, 0))
        if n >= ECHECS_MAX:
            raise TropDEssais(identifiant)
        # L'essai compte des maintenant : des envois simultanes ne passent
        # pas tous sous la limite pendant le calcul de l'empreinte.
        _echecs[identifiant] = n + 1, maintenant
    with closing(_base()) as cx:
        ligne = cx.execute("SELECT empreinte, actif FROM comptes WHERE identifiant = ?",
                           (identifiant,)).fetchone()
    # Desactive : le meme calcul, puis le meme refus qu'un mauvais mot de passe.
    # Une ligne sans mot de passe (compte retouche) coute le meme calcul.
    bon = correspond(ligne[0] if ligne and ligne[0] else _FACTICE, mot_de_passe or "") and bool(ligne and ligne[1])
    if bon:
        with _verrou:
            _echecs.pop(identifiant, None)
    return bon


def changer_mot_de_passe(identifiant, mot_de_passe, auteur=None):
    """Cree le mot de passe du compte, ou le remplace ; trace avec l'auteur s'il est donne."""
    if len(mot_de_passe) < LONGUEUR_MIN:
        raise ValueError(f"mot de passe de {LONGUEUR_MIN} caractères au moins")
    identifiant = identifiant.strip().lower()
    empreinte = empreinter(mot_de_passe)
    with _transaction() as cx:
        cx.execute("INSERT INTO comptes (identifiant, empreinte, profil) VALUES (?, ?, '{}') "
                   "ON CONFLICT (identifiant) DO UPDATE SET empreinte = excluded.empreinte",
                   (identifiant, empreinte))
        if auteur is not None:
            _tracer(cx, auteur, ["nouveau mot de passe"], identifiant)


def marque(identifiant):
    """Une courte trace du mot de passe du moment, portee par le cookie de session.

    Elle change avec le mot de passe (et avec `generation`, voir `fermer_sessions`) ;
    elle ne permet pas de retrouver le mot de passe (condensat de
    l'empreinte, elle-meme salee).
    """
    with closing(_base()) as cx:
        ligne = cx.execute("SELECT empreinte, generation FROM comptes WHERE identifiant = ?",
                           ((identifiant or "").strip().lower(),)).fetchone()
    empreinte, generation = ligne if ligne else ("", 0)
    # Generation 0 : la marque d'avant le compteur, les sessions ouvertes restent valides.
    source = f"{empreinte}|{generation}" if generation else empreinte
    return hashlib.sha256(source.encode()).hexdigest()[:16]


def fermer_session(sid, duree):
    """Ferme une seule session (un appareil) : son cookie est refuse jusqu'a
    son expiration (`duree` secondes au plus), puis l'entree disparait."""
    import time
    maintenant = time.time()
    with _transaction() as cx:
        cx.execute("DELETE FROM sessions_fermees WHERE expire < ?", (maintenant,))
        cx.execute("INSERT OR REPLACE INTO sessions_fermees (sid, expire) VALUES (?, ?)",
                   (sid, maintenant + duree))


def session_fermee(sid):
    """Vrai si la session `sid` a ete fermee par une deconnexion."""
    with closing(_base()) as cx:
        return cx.execute("SELECT 1 FROM sessions_fermees WHERE sid = ?", (sid,)).fetchone() is not None


def fermer_sessions(identifiant):
    """Change la marque du compte : toutes ses sessions ouvertes sont refusees.

    Repli pour les cookies d'avant l'identifiant de session (sans `sid`)."""
    with _transaction() as cx:
        cx.execute("UPDATE comptes SET generation = generation + 1 WHERE identifiant = ?",
                   ((identifiant or "").strip().lower(),))


def existe(identifiant):
    """True si le compte a deja un mot de passe."""
    with closing(_base()) as cx:
        # Une ligne creee par l'administration avant tout mot de passe n'en a pas.
        return cx.execute("SELECT 1 FROM comptes WHERE identifiant = ? AND empreinte != ''",
                          ((identifiant or "").strip().lower(),)).fetchone() is not None


# ── Administration des comptes (D4, superadmin) ────────────────────────

_SANS_AMBIGUITE = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def tirer_mot_de_passe(longueur=14):
    """Un mot de passe au hasard, sans caracteres que l'on confond (l/1, O/0)."""
    return "".join(secrets.choice(_SANS_AMBIGUITE) for _ in range(longueur))


def lignes(cx=None):
    """{identifiant: {"profil": dict ou None, "actif": bool}} pour chaque compte de la base.

    `cx` : la connexion d'une transaction en cours, pour lire ce qu'elle voit.
    """
    if cx is None:
        if not settings.COMPTES_LOCAUX:
            return {}
        with closing(_base()) as cx:
            return lignes(cx)
    rangs = cx.execute("SELECT identifiant, profil, actif FROM comptes").fetchall()
    resultat = {}
    for identifiant, profil, actif in rangs:
        try:
            profil = json.loads(profil or "{}")
        except ValueError:
            profil = {}
        resultat[identifiant] = {"profil": profil if isinstance(profil, dict) and profil else None,
                                 "actif": bool(actif)}
    return resultat


def _texte(identifiant, profil):
    return json.dumps({**profil, "identifiant": identifiant}, ensure_ascii=False)


def creer(identifiant, profil, mot_de_passe, auteur, action="creation", controle=None):
    """Cree le compte (profil, mot de passe, actif) et sa trace, tout ou rien.

    `controle(lignes)` peut lever `Refus` ; un identifiant deja en base leve `Existe`.
    """
    identifiant = identifiant.strip().lower()
    empreinte = empreinter(mot_de_passe)
    with _transaction() as cx:
        if controle:
            controle(lignes(cx))
        try:
            cx.execute("INSERT INTO comptes (identifiant, empreinte, profil, actif) VALUES (?, ?, ?, 1)",
                       (identifiant, empreinte, _texte(identifiant, profil)))
        except sqlite3.IntegrityError:
            raise Existe(identifiant) from None
        _tracer(cx, auteur, [action], identifiant)


def appliquer(identifiant, auteur, actions, profil=None, actif=None, controle=None):
    """Ecrit le profil et/ou l'etat du compte, puis ses traces, tout ou rien.

    `controle(lignes)` lit la base dans la meme transaction et peut lever
    `Refus` : deux ecritures simultanees ne passent pas toutes deux un
    controle qui ne vaut que pour l'une. Une ligne sans mot de passe est
    creee au besoin (compte du fichier) ; son empreinte vide ne correspond a rien.
    """
    identifiant = identifiant.strip().lower()
    with _transaction() as cx:
        if controle:
            controle(lignes(cx))
        if profil is not None:
            cx.execute("INSERT INTO comptes (identifiant, empreinte, profil) VALUES (?, '', ?) "
                       "ON CONFLICT (identifiant) DO UPDATE SET profil = excluded.profil",
                       (identifiant, _texte(identifiant, profil)))
        if actif is not None:
            cx.execute("INSERT INTO comptes (identifiant, empreinte, profil, actif) VALUES (?, '', '{}', ?) "
                       "ON CONFLICT (identifiant) DO UPDATE SET actif = excluded.actif",
                       (identifiant, int(bool(actif))))
        _tracer(cx, auteur, actions, identifiant)


def activer_par_commande(identifiant):
    """Reactive le compte hors de l'ecran (secours) ; trace par « commande »."""
    appliquer(identifiant, "commande", ["reactivation"], actif=True)


def identifiants_traces():
    """Auteurs et cibles des traces : des noms deja utilises, a ne pas redonner."""
    with closing(_base()) as cx:
        return {str(v).lower() for rang in cx.execute("SELECT auteur, cible FROM traces") for v in rang}


def traces(nombre=30):
    """Les dernieres actions de l'administration, la plus recente d'abord."""
    with closing(_base()) as cx:
        return [{"le": le, "auteur": a, "action": ac, "cible": c} for le, a, ac, c in cx.execute(
            "SELECT le, auteur, action, cible FROM traces ORDER BY rowid DESC LIMIT ?", (nombre,))]
