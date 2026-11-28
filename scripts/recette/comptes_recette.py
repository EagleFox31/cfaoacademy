"""Paquet de comptes de test de la recette 8088 (realm cfao), réutilisable et supprimable.

Mode d'emploi (depuis la racine du dépôt) :
    python scripts/recette/comptes_recette.py creer       [identifiant ...]  # crée, désactivés (idempotent)
    python scripts/recette/comptes_recette.py activer     [identifiant ...]  # nouveau mot de passe, active
    python scripts/recette/comptes_recette.py desactiver  [identifiant ...]
    python scripts/recette/comptes_recette.py supprimer   [identifiant ...]
Sans identifiant : tous les comptes de comptes_recette.json.

- Recette seule : conteneur Keycloak `cfao-recette-keycloak-1` (projet compose `cfao-recette`,
  servi sur http://localhost:8088), realm `cfao`. Toute autre cible est refusée, la prod jamais.
- Identifiants admin : ceux du compose de recette, lus DANS le conteneur
  (`$KC_BOOTSTRAP_ADMIN_USERNAME` / `$KC_BOOTSTRAP_ADMIN_PASSWORD`) ; leur valeur ne sort jamais.
- Mots de passe : tirés à chaque `activer`, jamais affichés, écrits seulement dans
  `~/.cfao/recette-comptes.json` (hors dépôt, droits du seul utilisateur), que lisent les
  scripts Playwright : `json.load(open(Path.home()/".cfao/recette-comptes.json"))[identifiant]["mot_de_passe"]`.
- La filiale déclarée est posée en attribut Keycloak `scopeNode`.
- Affectation de recette dans le core (`cfaoacademy-core-1`, projet `cfaoacademy`) : `activer`
  crée l'utilisateur core (lié au `sub` Keycloak) et une affectation rôle @ filiale déclarée,
  idempotente ; `supprimer` les retire. Sans elle, les modules qui lisent `GET /api/v1/core/me`
  (planning, needs) n'ont aucun périmètre et répondent 403.
Python, bibliothèque standard seule.
"""
import argparse
import json
import os
import secrets
import subprocess
import sys
from pathlib import Path

CONTENEUR = "cfao-recette-keycloak-1"
PROJET = "cfao-recette"
REALM = "cfao"
URL_RECETTE = "http://localhost:8088"
DOMAINE = "@cfao.test"
KCADM = "/opt/keycloak/bin/kcadm.sh"
CONTENEUR_CORE = "cfaoacademy-core-1"
PROJET_CORE = "cfaoacademy"

# Code exécuté dans le core (manage.py shell) ; paramètres passés en variables d'environnement.
_CORE_AFFECTER = """
import os
from identity.models import OrgUnit, RoleAssignment, User
sub, email, role = os.environ["SUB"], os.environ["EMAIL"], os.environ["ROLE"]
unit = OrgUnit.objects.get(code=os.environ["CODE"])
User.objects.filter(email=email).exclude(keycloak_sub=sub).delete()
u, _ = User.objects.get_or_create(keycloak_sub=sub, defaults={
    "email": email, "first_name": "Preuve", "last_name": role})
u.assignments.exclude(role=role, scope_unit=unit).delete()
a, cree = RoleAssignment.objects.get_or_create(user=u, role=role, scope_unit=unit)
if not a.active:
    a.active = True
    a.save(update_fields=["active"])
u.recompute_scope_paths()
print("AFFECTATION", "creee" if cree else "deja-la")
"""
_CORE_RETIRER = """
import os
from identity.models import User
n = User.objects.filter(email=os.environ["EMAIL"]).delete()[0]
print("AFFECTATION", "retiree" if n else "absente")
"""
ICI = Path(__file__).resolve().parent
DECLARATION = ICI / "comptes_recette.json"


class Refus(Exception):
    """Cible ou compte hors de la recette : rien n'est fait."""


def fichier_secrets() -> Path:
    return Path(os.environ.get("CFAO_RECETTE_SECRETS") or Path.home() / ".cfao" / "recette-comptes.json")


def verifier_cible(conteneur=CONTENEUR, realm=REALM, url=URL_RECETTE, projet=None):
    """Refuse tout ce qui n'est pas la recette 8088. `projet` = label compose lu sur le conteneur."""
    if conteneur != CONTENEUR or realm != REALM or url.rstrip("/") != URL_RECETTE:
        raise Refus(f"cible refusée ({conteneur}, {realm}, {url}) : recette 8088 seulement")
    if projet is not None and projet != PROJET:
        raise Refus(f"le conteneur {conteneur} n'appartient pas au projet {PROJET}")


def verifier_compte(identifiant: str, declares: dict):
    if not identifiant.endswith(DOMAINE):
        raise Refus(f"{identifiant} : seuls les comptes {DOMAINE} sont gérés")
    if identifiant not in declares:
        raise Refus(f"{identifiant} : absent de {DECLARATION.name}")


def lire_declaration(chemin=DECLARATION) -> dict:
    comptes = json.loads(Path(chemin).read_text(encoding="utf-8"))["comptes"]
    return {c["identifiant"]: c for c in comptes}


# --- fichier local des mots de passe ---------------------------------------------

def lire_secrets() -> dict:
    f = fichier_secrets()
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}


def ecrire_secrets(donnees: dict):
    f = fichier_secrets()
    f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as h:
        json.dump(donnees, h, ensure_ascii=False, indent=1)
    os.replace(tmp, f)
    try:
        os.chmod(f, 0o600)
    except OSError:
        pass


def oublier(identifiant: str):
    d = lire_secrets()
    if d.pop(identifiant, None) is not None:
        ecrire_secrets(d)


# --- Keycloak (kcadm dans le conteneur de recette) -------------------------------

def _kc(script: str, mdp: str = "") -> tuple[int, str]:
    env = dict(os.environ, PW=mdp)
    r = subprocess.run(["docker", "exec", "-e", "PW", CONTENEUR, "sh", "-c", script],
                       env=env, capture_output=True, text=True, encoding="utf-8", errors="replace")
    sortie = r.stdout + r.stderr
    return r.returncode, sortie.replace(mdp, "***") if mdp else sortie


def _ok(rc, sortie, quoi):
    if rc != 0:
        raise RuntimeError(f"{quoi} : échec ({sortie.strip()[:300]})")


def connecter():
    r = subprocess.run(["docker", "inspect", CONTENEUR, "--format",
                        '{{index .Config.Labels "com.docker.compose.project"}}'],
                       capture_output=True, text=True)
    verifier_cible(projet=r.stdout.strip() if r.returncode == 0 else "")
    rc, out = _kc(f'{KCADM} config credentials --server http://localhost:8080/auth --realm master '
                  f'--user "$KC_BOOTSTRAP_ADMIN_USERNAME" --password "$KC_BOOTSTRAP_ADMIN_PASSWORD"')
    _ok(rc, out, "connexion admin")


# --- core (affectation de recette) ------------------------------------------------

def verifier_core(conteneur=CONTENEUR_CORE, projet=None):
    if conteneur != CONTENEUR_CORE:
        raise Refus(f"core refusé ({conteneur}) : recette 8088 seulement")
    if projet is not None and projet != PROJET_CORE:
        raise Refus(f"le conteneur {conteneur} n'appartient pas au projet {PROJET_CORE}")


def _core(code: str, **params) -> str:
    r = subprocess.run(["docker", "inspect", CONTENEUR_CORE, "--format",
                        '{{index .Config.Labels "com.docker.compose.project"}}'],
                       capture_output=True, text=True)
    verifier_core(projet=r.stdout.strip() if r.returncode == 0 else "")
    cmd = ["docker", "exec"]
    for k in params:
        cmd += ["-e", k]
    cmd += [CONTENEUR_CORE, "python", "manage.py", "shell", "-c", code]
    r = subprocess.run(cmd, env=dict(os.environ, **params), capture_output=True, text=True,
                       encoding="utf-8", errors="replace")
    sortie = r.stdout + r.stderr
    if r.returncode != 0 or "AFFECTATION" not in sortie:
        raise RuntimeError(f"core : échec ({sortie.strip()[-300:]})")
    return sortie.split("AFFECTATION", 1)[1].split()[0]


def affecter(compte: dict, sub: str) -> str:
    return _core(_CORE_AFFECTER, SUB=sub, EMAIL=compte["identifiant"],
                 ROLE=compte["role"], CODE=compte["filiale"])


def retirer_affectation(compte: dict) -> str:
    return _core(_CORE_RETIRER, EMAIL=compte["identifiant"])


def identifiant_kc(identifiant: str):
    rc, out = _kc(f"{KCADM} get users -r {REALM} -q username={identifiant} -q exact=true --fields id")
    _ok(rc, out, "lecture")
    lignes = json.loads(out[out.index("["):]) if "[" in out else []
    return lignes[0]["id"] if lignes else None


def creer(compte: dict) -> str:
    u = compte["identifiant"]
    uid = identifiant_kc(u)
    if uid is None:
        rc, out = _kc(f"{KCADM} create users -r {REALM} -s username={u} -s email={u} "
                      f"-s emailVerified=true -s firstName=Preuve -s lastName={compte['role']} "
                      f"-s enabled=false -s 'attributes.scopeNode=[\"{compte['filiale']}\"]'")
        _ok(rc, out, f"création {u}")
        uid = identifiant_kc(u)
        etat = "créé"
    else:
        rc, out = _kc(f"{KCADM} update users/{uid} -r {REALM} "
                      f"-s 'attributes.scopeNode=[\"{compte['filiale']}\"]'")
        _ok(rc, out, f"mise à jour {u}")
        etat = "déjà là"
    rc, out = _kc(f"{KCADM} add-roles -r {REALM} --uusername {u} --rolename {compte['role']}")
    _ok(rc, out, f"rôle {compte['role']} pour {u}")
    print(f"{u} : {etat} ({compte['role']}, {compte['filiale']})")
    return uid


def activer(compte: dict):
    u = compte["identifiant"]
    uid = creer(compte)
    mdp = secrets.token_urlsafe(18) + "A1!"
    rc, out = _kc(f'{KCADM} set-password -r {REALM} --username {u} --new-password "$PW"', mdp)
    _ok(rc, out, f"mot de passe {u}")
    rc, out = _kc(f"{KCADM} update users/{uid} -r {REALM} -s enabled=true -s 'requiredActions=[]'")
    _ok(rc, out, f"activation {u}")
    d = lire_secrets()
    d[u] = {"mot_de_passe": mdp, "role": compte["role"], "filiale": compte["filiale"], "url": URL_RECETTE}
    ecrire_secrets(d)
    del mdp
    etat = affecter(compte, uid)
    print(f"{u} : activé (mot de passe dans {fichier_secrets()}), affectation core {etat}")


def desactiver(compte: dict):
    u = compte["identifiant"]
    uid = identifiant_kc(u)
    if uid:
        rc, out = _kc(f"{KCADM} update users/{uid} -r {REALM} -s enabled=false")
        _ok(rc, out, f"désactivation {u}")
    oublier(u)
    print(f"{u} : désactivé" if uid else f"{u} : absent")


def supprimer(compte: dict):
    u = compte["identifiant"]
    retirer_affectation(compte)
    uid = identifiant_kc(u)
    if uid:
        rc, out = _kc(f"{KCADM} delete users/{uid} -r {REALM}")
        _ok(rc, out, f"suppression {u}")
    oublier(u)
    print(f"{u} : supprimé" if uid else f"{u} : absent")


ACTIONS = {"creer": creer, "activer": activer, "desactiver": desactiver, "supprimer": supprimer}


def main(argv=None):
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description="Comptes de test de la recette 8088 (realm cfao).")
    p.add_argument("action", choices=ACTIONS)
    p.add_argument("identifiants", nargs="*")
    p.add_argument("--declaration", default=str(DECLARATION))
    a = p.parse_args(argv)
    declares = lire_declaration(a.declaration)
    cibles = a.identifiants or list(declares)
    try:
        for u in cibles:
            verifier_compte(u, declares)
        connecter()
    except Refus as e:
        print(f"REFUS : {e}", file=sys.stderr)
        return 2
    for u in cibles:
        ACTIONS[a.action](declares[u])
    return 0


if __name__ == "__main__":
    sys.exit(main())
