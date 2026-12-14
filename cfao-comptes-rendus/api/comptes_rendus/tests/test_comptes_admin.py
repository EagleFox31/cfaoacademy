"""Administration des comptes locaux (D4) : superadmin seul, jamais de suppression."""
import pytest

from core.auth import comptes, locale
from core.auth.identity import profil_local

URL = "/cr-donnees/administration/comptes"
NOUVEAU = {"identifiant": "nouvelle.formatrice", "firstName": "Nina", "lastName": "Essai", "roles": ["trainer"]}


@pytest.fixture
def base(settings, tmp_path, pdp_fidele, monkeypatch):
    settings.COMPTES_LOCAUX = str(tmp_path / "comptes.sqlite")
    monkeypatch.setattr(comptes, "_echecs", {})
    return settings


@pytest.fixture
def tech(client, base):
    return client("tech")


def creer(tech, **champs):
    return tech.post(URL, {**NOUVEAU, **champs}, format="json")


def connecter(anonyme, identifiant, mot_de_passe):
    return anonyme.post("/cr-donnees/connexion",
                        {"identifiant": identifiant, "motDePasse": mot_de_passe}, format="json")


def test_la_liste_montre_les_comptes_du_fichier(tech):
    r = tech.get(URL)
    assert r.status_code == 200
    corps = r.json()
    ids = {c["identifiant"] for c in corps["comptes"]}
    assert {"f.a", "adm", "tech"} <= ids
    assert all(c["actif"] for c in corps["comptes"])
    assert corps["roles"][0] == "trainer" and corps["traces"] == []
    assert not any("empreinte" in c or "motDePasse" in c for c in corps["comptes"])


def test_creer_un_compte_donne_un_mot_de_passe_qui_ouvre_la_session(tech, anonyme, settings):
    r = creer(tech)
    assert r.status_code == 201
    mdp = r.json()["motDePasse"]
    assert len(mdp) >= 12 and r.json()["compte"]["roles"] == ["trainer"]
    assert "nouvelle.formatrice" in {c["identifiant"] for c in tech.get(URL).json()["comptes"]}
    settings.DEPLOYMENT_MODE = "local"
    r = connecter(anonyme, "nouvelle.formatrice", mdp)
    assert r.status_code == 200 and r.json()["id"] == "nouvelle.formatrice"


@pytest.mark.parametrize("identifiant", ["f.a", "F.A", "tech", "fl"])
def test_un_identifiant_existant_est_refuse(tech, identifiant):
    assert creer(tech, identifiant=identifiant).status_code == 409


def test_un_compte_cree_deux_fois_est_refuse(tech):
    assert creer(tech).status_code == 201
    assert creer(tech).status_code == 409


@pytest.mark.parametrize("champs", [
    {"identifiant": "a"}, {"identifiant": "avec espace"}, {"identifiant": "../x"}, {"identifiant": ""},
    {"firstName": ""}, {"lastName": "   "}, {"lastName": "x" * 81},
    {"roles": []}, {"roles": ["inconnu"]}, {"roles": "trainer"},
    {"roles": [1]},
])
def test_une_creation_invalide_est_refusee(tech, champs):
    assert creer(tech, **champs).status_code == 400


def test_changer_les_roles_et_le_nom(tech):
    r = tech.patch(f"{URL}/f.a", {"roles": ["trainer", "lecteur_cr"], "lastName": "Nouvelle"}, format="json")
    assert r.status_code == 200
    assert r.json()["compte"]["roles"] == ["trainer", "lecteur_cr"]
    p = profil_local("f.a")
    assert p["roles"] == ["trainer", "lecteur_cr"] and p["lastName"] == "Nouvelle" and p["id"] == "f-a"
    actions = [t["action"] for t in tech.get(URL).json()["traces"]]
    assert actions == ["nom", "roles : trainer, lecteur_cr"]


def test_un_compte_inconnu_donne_404(tech):
    assert tech.patch(f"{URL}/personne", {"actif": False}, format="json").status_code == 404
    assert tech.post(f"{URL}/personne/mot-de-passe").status_code == 404


def test_desactiver_ferme_la_connexion_et_les_sessions_ouvertes(tech, anonyme, settings):
    mdp = creer(tech).json()["motDePasse"]
    settings.DEPLOYMENT_MODE = "local"
    assert connecter(anonyme, "nouvelle.formatrice", mdp).status_code == 200
    settings.DEPLOYMENT_MODE = "standalone"
    r = tech.patch(f"{URL}/nouvelle.formatrice", {"actif": False}, format="json")
    assert r.status_code == 200 and r.json()["compte"]["actif"] is False
    settings.DEPLOYMENT_MODE = "local"
    # La session deja ouverte est refusee.
    assert anonyme.get("/cr-donnees/session").status_code in (401, 403)
    assert connecter(anonyme, "nouvelle.formatrice", mdp).status_code == 401
    settings.DEPLOYMENT_MODE = "standalone"
    # Le compte reste dans la liste (jamais supprime), en fin de liste.
    lignes = tech.get(URL).json()["comptes"]
    assert lignes[-1]["identifiant"] == "nouvelle.formatrice" and lignes[-1]["actif"] is False
    assert tech.patch(f"{URL}/nouvelle.formatrice", {"actif": True}, format="json").status_code == 200
    settings.DEPLOYMENT_MODE = "local"
    assert connecter(anonyme, "nouvelle.formatrice", mdp).status_code == 200


def test_desactiver_un_compte_du_fichier(tech, anonyme, settings):
    comptes.changer_mot_de_passe("f.b", "secret1-assez-long")
    assert tech.patch(f"{URL}/f.b", {"actif": False}, format="json").status_code == 200
    settings.DEPLOYMENT_MODE = "local"
    assert connecter(anonyme, "f.b", "secret1-assez-long").status_code == 401
    anonyme.cookies[locale.COOKIE] = locale.signer_session("f-b", False)[0]
    assert anonyme.get("/cr-donnees/session").status_code in (401, 403)


@pytest.mark.parametrize("actif", ["non", 0, None])
def test_actif_doit_etre_un_booleen(tech, actif):
    assert tech.patch(f"{URL}/f.a", {"actif": actif}, format="json").status_code == 400


def test_nouveau_mot_de_passe(tech, anonyme, settings):
    ancien = creer(tech).json()["motDePasse"]
    r = tech.post(f"{URL}/nouvelle.formatrice/mot-de-passe")
    assert r.status_code == 200
    nouveau = r.json()["motDePasse"]
    assert nouveau != ancien
    settings.DEPLOYMENT_MODE = "local"
    assert connecter(anonyme, "nouvelle.formatrice", ancien).status_code == 401
    assert connecter(anonyme, "nouvelle.formatrice", nouveau).status_code == 200


def test_le_superadmin_ne_peut_ni_se_desactiver_ni_perdre_son_role(tech):
    assert tech.patch(f"{URL}/tech", {"actif": False}, format="json").status_code == 409
    assert tech.patch(f"{URL}/tech", {"roles": ["trainer"]}, format="json").status_code == 409
    p = profil_local("tech")
    assert p is not None and "superadmin" in p["roles"]
    # Ajouter un role a son propre compte reste possible.
    assert tech.patch(f"{URL}/tech", {"roles": ["lecteur_cr", "superadmin"]}, format="json").status_code == 200


def test_les_traces_ne_contiennent_jamais_le_mot_de_passe(tech):
    mdp = creer(tech).json()["motDePasse"]
    nouveau = tech.post(f"{URL}/nouvelle.formatrice/mot-de-passe").json()["motDePasse"]
    traces = tech.get(URL).json()["traces"]
    assert [t["action"] for t in traces] == ["nouveau mot de passe", "creation (roles : trainer)"]
    assert all(t["auteur"] == "tech" and t["auteurNom"] == "Equipe Technique" for t in traces)
    texte = repr(traces)
    assert mdp not in texte and nouveau not in texte


@pytest.mark.parametrize("qui", ["adm", "f-a", "lect", "fl"])
def test_seul_le_superadmin_gere_les_comptes(client, base, qui):
    c = client(qui)
    assert c.get(URL).status_code == 403
    assert c.post(URL, NOUVEAU, format="json").status_code == 403
    assert c.patch(f"{URL}/f.b", {"actif": False}, format="json").status_code == 403
    assert c.post(f"{URL}/f.b/mot-de-passe").status_code == 403
    assert comptes.lignes() == {}


def test_chaque_route_passe_par_le_pep(tech, pdp_fidele):
    tech.get(URL)
    creer(tech)
    tech.patch(f"{URL}/f.a", {"actif": True}, format="json")
    tech.post(f"{URL}/f.a/mot-de-passe")
    vues = {(d["kind"], d["action"]) for d in pdp_fidele.demandes}
    assert {("compte_local", "read"), ("compte_local", "create"), ("compte_local", "update")} <= vues


def test_sans_base_des_comptes_ils_sont_geres_ailleurs(tech, settings):
    settings.COMPTES_LOCAUX = ""
    assert tech.get(URL).status_code == 409
    assert creer(tech).status_code == 409


def test_le_fichier_des_profils_n_est_pas_modifie(tech, settings):
    from pathlib import Path
    avant = Path(settings.PROFILS_LOCAUX).read_text(encoding="utf-8")
    creer(tech)
    tech.patch(f"{URL}/f.a", {"roles": ["ki"]}, format="json")
    assert Path(settings.PROFILS_LOCAUX).read_text(encoding="utf-8") == avant


# ── Revue de securite T5 ───────────────────────────────────────────────

def _ecrire_fichier(settings, profils):
    import json
    from pathlib import Path
    Path(settings.PROFILS_LOCAUX).write_text(json.dumps(profils), encoding="utf-8")


def test_retire_du_fichier_un_compte_retouche_disparait(tech, settings):
    from core.auth.identity import profils_fichier
    PROFILS_REFERENTIEL = profils_fichier()
    assert tech.patch(f"{URL}/f.a", {"roles": ["superadmin"]}, format="json").status_code == 200
    assert profil_local("f.a")["roles"] == ["superadmin"]
    _ecrire_fichier(settings, [p for p in PROFILS_REFERENTIEL if p["identifiant"] != "f.a"])
    assert profil_local("f.a") is None
    assert "f.a" not in {c["identifiant"] for c in tech.get(URL).json()["comptes"]}


def test_une_retouche_de_fichier_n_ecrit_que_roles_et_nom(tech):
    tech.patch(f"{URL}/f.a", {"roles": ["ki"]}, format="json")
    profil = comptes.lignes()["f.a"]["profil"]
    assert profil["origine"] == "fichier"
    assert set(profil) <= {"origine", "base", "identifiant", "roles", "firstName", "lastName"}


def test_un_compte_cree_a_l_ecran_porte_son_origine(tech):
    creer(tech)
    assert comptes.lignes()["nouvelle.formatrice"]["profil"]["origine"] == "ecran"
    assert "origine" not in locale_profil("nouvelle.formatrice")


def locale_profil(user_id):
    from core.auth.identity import profil_par_id
    return profil_par_id(user_id)


def test_une_ligne_sans_origine_ne_donne_aucun_profil(tech):
    import json
    import sqlite3
    comptes.lignes()  # cree les tables
    with sqlite3.connect(comptes.settings.COMPTES_LOCAUX) as cx:
        cx.execute("INSERT INTO comptes (identifiant, empreinte, profil) VALUES (?, '', ?)",
                   ("fantome", json.dumps({"id": "fantome", "roles": ["superadmin"]})))
        cx.execute("INSERT INTO comptes (identifiant, empreinte, profil) VALUES (?, '', ?)",
                   ("f.b", json.dumps({"roles": ["superadmin"]})))
    assert locale_profil("fantome") is None
    assert profil_local("f.b")["roles"] == ["trainer"]
    assert "fantome" not in {c["identifiant"] for c in tech.get(URL).json()["comptes"]}


@pytest.mark.parametrize("identifiant", ["f-a", "equipe.technique", "ancien.owner", "ancien.erreur", "deja.trace"])
def test_un_id_deja_vu_ne_peut_pas_etre_redonne(tech, identifiant):
    from comptes_rendus import models
    models.Brouillon.objects.create(owner="Ancien.Owner", ident="x", contenu={}, modifie_le="2026-01-01")
    models.Erreur.objects.create(origine="service", owner="ancien.erreur", action="essai")
    comptes.changer_mot_de_passe("deja.trace", "secret1-assez-long", auteur="tech")
    assert creer(tech, identifiant=identifiant).status_code == 409


def test_le_compte_technique_configure_est_reserve(tech, monkeypatch):
    monkeypatch.setenv("CR_COMPTE_TECHNIQUE", "Equipe.Essai")
    assert creer(tech, identifiant="equipe.essai").status_code == 409


def test_les_roles_inconnus_de_l_ecran_sont_conserves(tech, settings):
    from core.auth.identity import profils_fichier
    PROFILS_REFERENTIEL = profils_fichier()
    _ecrire_fichier(settings, [{**p, "roles": ["trainer", "workshop_manager"]} if p["identifiant"] == "f.c" else p
                               for p in PROFILS_REFERENTIEL])
    ligne = next(c for c in tech.get(URL).json()["comptes"] if c["identifiant"] == "f.c")
    assert ligne["roles"] == ["trainer"] and ligne["autresRoles"] == ["workshop_manager"]
    assert tech.patch(f"{URL}/f.c", {"roles": ["ki"]}, format="json").status_code == 200
    assert profil_local("f.c")["roles"] == ["ki", "workshop_manager"]
    # Meme jeu de roles connus : rien n'est ecrit ni trace.
    assert tech.patch(f"{URL}/f.c", {"roles": ["ki"]}, format="json").status_code == 200
    assert [t["action"] for t in tech.get(URL).json()["traces"]] == ["roles : ki"]


def test_le_dernier_superadmin_actif_ne_peut_pas_etre_retire(client, tech, monkeypatch):
    assert creer(tech, identifiant="s2", roles=["superadmin"]).status_code == 201
    s2 = client("s2")
    origine = comptes.lignes

    def course(cx=None):
        # Une autre requete a desactive s2 juste avant cette transaction.
        if cx is not None and cx.isolation_level is None:
            cx.execute("UPDATE comptes SET actif = 0 WHERE identifiant = 's2'")
        return origine(cx)

    monkeypatch.setattr(comptes, "lignes", course)
    r = s2.patch(f"{URL}/tech", {"actif": False}, format="json")
    assert r.status_code == 409 and "dernier superadmin" in r.json()["erreur"]
    monkeypatch.setattr(comptes, "lignes", origine)
    assert profil_local("tech") is not None and profil_local("s2") is not None


def test_un_autre_superadmin_peut_etre_retire(client, tech):
    creer(tech, identifiant="s2", roles=["superadmin"])
    assert client("s2").patch(f"{URL}/tech", {"roles": ["lecteur_cr"]}, format="json").status_code == 200
    assert profil_local("tech")["roles"] == ["lecteur_cr"]


def test_le_mot_de_passe_n_est_jamais_mis_en_cache(tech):
    assert creer(tech)["Cache-Control"] == "no-store"
    assert tech.post(f"{URL}/nouvelle.formatrice/mot-de-passe")["Cache-Control"] == "no-store"


def test_une_creation_dont_la_trace_echoue_n_ecrit_rien(base, monkeypatch):
    def panne(*a):
        raise RuntimeError("disque plein")
    monkeypatch.setattr(comptes, "_tracer", panne)
    with pytest.raises(RuntimeError):
        comptes.creer("x.y", {"id": "x.y", "origine": "ecran"}, "secret1-assez-long", "tech")
    assert comptes.lignes() == {}


def test_activer_compte_par_commande(tech, capsys):
    from django.core.management import call_command
    from django.core.management.base import CommandError
    creer(tech)
    tech.patch(f"{URL}/nouvelle.formatrice", {"actif": False}, format="json")
    call_command("activer_compte", "nouvelle.formatrice")
    assert profil_local("nouvelle.formatrice") is not None
    assert tech.get(URL).json()["traces"][0] == {**tech.get(URL).json()["traces"][0],
                                                 "auteur": "commande", "action": "reactivation"}
    call_command("activer_compte", "nouvelle.formatrice")
    assert "deja actif" in capsys.readouterr().out
    with pytest.raises(CommandError):
        call_command("activer_compte", "personne")


def test_compte_technique_refuse_un_id_deja_pris(base, settings, monkeypatch, capsys):
    from pathlib import Path
    from django.core.management import call_command
    settings.DEPLOYMENT_MODE = "local"
    monkeypatch.setenv("CR_COMPTE_TECHNIQUE", "nouveau.tech")
    monkeypatch.setenv("CR_COMPTE_TECHNIQUE_MDP", "secret1-assez-long")
    comptes.creer("autre", {"id": "equipe.technique", "roles": ["trainer"], "origine": "ecran"}, "secret1-assez-long", "tech")
    avant = Path(settings.PROFILS_LOCAUX).read_text(encoding="utf-8")
    call_command("compte_technique")
    assert "deja pris" in capsys.readouterr().err
    assert Path(settings.PROFILS_LOCAUX).read_text(encoding="utf-8") == avant
    assert not comptes.existe("nouveau.tech")


# ── Contre-revue T5 (passe 2) ──────────────────────────────────────────

def test_remis_dans_le_fichier_autrement_un_compte_perd_son_ancienne_retouche(tech, settings):
    from core.auth.identity import profils_fichier
    fichier = profils_fichier()
    tech.patch(f"{URL}/f.a", {"roles": ["superadmin"]}, format="json")
    _ecrire_fichier(settings, [p for p in fichier if p["identifiant"] != "f.a"])
    assert profil_local("f.a") is None
    _ecrire_fichier(settings, [{**p, "roles": ["ki"]} if p["identifiant"] == "f.a" else p for p in fichier])
    assert profil_local("f.a")["roles"] == ["ki"]


def test_une_retouche_vaut_tant_que_la_ligne_du_fichier_ne_change_pas(tech):
    tech.patch(f"{URL}/f.a", {"roles": ["ki"]}, format="json")
    assert profil_local("f.a")["roles"] == ["ki"]
    assert "base" not in locale_profil("f-a")


def test_un_compte_desactive_le_reste_quand_le_fichier_change(tech, settings):
    from core.auth.identity import profils_fichier
    fichier = profils_fichier()
    tech.patch(f"{URL}/f.a", {"actif": False}, format="json")
    _ecrire_fichier(settings, [{**p, "roles": ["ki"]} if p["identifiant"] == "f.a" else p for p in fichier])
    assert profil_local("f.a") is None


def test_une_modification_concurrente_n_est_pas_effacee(tech, monkeypatch):
    origine = comptes.lignes

    def course(cx=None):
        # Une autre requete a change les roles de f.a juste avant cette transaction.
        if cx is not None and cx.isolation_level is None:
            comptes.lignes = origine
            from core.auth.identity import empreinte_fichier, profils_fichier
            brut = next(p for p in profils_fichier() if p["identifiant"] == "f.a")
            import json
            cx.execute("INSERT INTO comptes (identifiant, empreinte, profil) VALUES ('f.a', '', ?)",
                       (json.dumps({"origine": "fichier", "base": empreinte_fichier(brut), "roles": ["ki"]}),))
        return origine(cx)

    monkeypatch.setattr(comptes, "lignes", course)
    r = tech.patch(f"{URL}/f.a", {"firstName": "Autre"}, format="json")
    monkeypatch.setattr(comptes, "lignes", origine)
    assert r.status_code == 409 and "rechargez" in r.json()["erreur"]
    assert profil_local("f.a")["firstName"] != "Autre"


def test_un_fichier_illisible_bloque_les_ecritures(tech, settings, monkeypatch):
    from core.auth import identity
    from comptes_rendus import comptes_admin
    lu = identity.profils_fichier()
    # Illisible pour l'ecriture, pas pour l'authentification du superadmin.
    monkeypatch.setattr(comptes_admin, "fichier_lisible", lambda: False)
    monkeypatch.setattr(comptes_admin, "profils_fichier", lambda: [])
    assert creer(tech, identifiant="f.a").status_code == 503
    assert tech.patch(f"{URL}/f.a", {"roles": ["ki"]}, format="json").status_code == 503
    assert comptes.lignes() == {} and len(lu) > 0


def test_fichier_lisible(settings, tmp_path):
    from core.auth.identity import fichier_lisible
    chemin = tmp_path / "profils.json"
    settings.PROFILS_LOCAUX = str(chemin)
    chemin.write_text("[]", encoding="utf-8")
    assert fichier_lisible()
    chemin.write_text("{ casse", encoding="utf-8")
    assert not fichier_lisible()


@pytest.mark.parametrize("ident", ["anonymous", "demo-user"])
def test_les_ids_de_repli_sont_reserves(tech, ident):
    assert creer(tech, identifiant=ident).status_code == 409


def test_un_compte_de_l_ecran_qui_reprend_l_id_d_un_compte_du_fichier_est_ecarte(base):
    comptes.creer("intrus", {"id": "f-a", "roles": ["superadmin"], "origine": "ecran"}, "secret1-assez-long", "tech")
    assert locale_profil("f-a")["roles"] != ["superadmin"]
    assert profil_local("intrus") is None


def test_les_commandes_tracent_le_mot_de_passe(base):
    from django.core.management import call_command
    call_command("mot_de_passe", "f.a")
    assert any(t["auteur"] == "commande" and t["cible"] == "f.a" for t in comptes.traces())


def test_un_nouveau_mot_de_passe_ferme_les_sessions_ouvertes(anonyme, base, settings):
    comptes.changer_mot_de_passe("f.b", "secret1-assez-long")
    settings.DEPLOYMENT_MODE = "local"
    assert connecter(anonyme, "f.b", "secret1-assez-long").status_code == 200
    assert anonyme.get("/cr-donnees/session").status_code == 200
    comptes.changer_mot_de_passe("f.b", "secret2-assez-long")
    assert anonyme.get("/cr-donnees/session").status_code in (401, 403)
    assert connecter(anonyme, "f.b", "secret2-assez-long").status_code == 200
    assert anonyme.get("/cr-donnees/session").status_code == 200


def test_un_cookie_de_l_ancien_format_est_refuse_en_mode_local(anonyme, base, settings):
    from django.core import signing
    comptes.changer_mot_de_passe("f.b", "secret1-assez-long")
    settings.DEPLOYMENT_MODE = "local"
    ancien = "n:" + signing.TimestampSigner(salt=locale._SELS["n"][0]).sign("f-b")
    anonyme.cookies[locale.COOKIE] = ancien
    assert anonyme.get("/cr-donnees/session").status_code in (401, 403)


def test_en_mode_autonome_la_marque_du_cookie_est_ignoree(anonyme, base, settings):
    settings.DEPLOYMENT_MODE = "standalone"
    valeur, _ = locale.signer_session("f-b", False, marque="perimee")
    anonyme.cookies[locale.COOKIE] = valeur
    assert anonyme.get("/cr-donnees/session").status_code == 200
