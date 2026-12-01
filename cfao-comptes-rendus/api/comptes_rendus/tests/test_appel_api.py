"""Appel quotidien (L3) : jours, enregistrement, validation, droits, concurrence.

Session fictive S-2602 (09 au 13/03/2026, cinq jours ouvres, formateur f-a,
inscrits Kone et Zola). Les droits passent par `pdp_fidele`.
"""
from datetime import date

import pytest

from comptes_rendus import appel as module_appel
from comptes_rendus.models import Appel, Inscription, Presence


@pytest.fixture
def s2602(referentiel):
    return referentiel["S-2602"]


def url(session, jour=None, suffixe=""):
    base = f"/cr-donnees/sessions/{session.pk}/appels"
    return f"{base}/{jour}{suffixe}" if jour else base


def ids(session):
    return {i.stagiaire.nom: str(i.pk) for i in Inscription.objects.filter(session=session).select_related("stagiaire")}


def enregistrer(c, session, jour, statuts, revision=0):
    return c.put(url(session, jour), {"revision": revision, "statuts": statuts}, format="json")


def valider(c, session, jour, revision):
    return c.post(url(session, jour, "/validation"), {"revision": revision}, format="json")


# ── Jours et lecture ───────────────────────────────────────────────────

def test_les_jours_d_appel_sont_les_jours_ouvres_de_la_session(client, pdp_fidele, s2602):
    r = client("f-a").get(url(s2602))
    assert r.status_code == 200
    jours = r.json()["jours"]
    assert [j["jour"] for j in jours] == ["2026-03-09", "2026-03-10", "2026-03-11", "2026-03-12", "2026-03-13"]
    assert all(j["etat"] == "a_faire" and j["inscrits"] == 2 and j["renseignes"] == 0 for j in jours)


def test_les_week_ends_sont_exclus(referentiel):
    jours = module_appel.jours_d_appel(referentiel["S-2603"])  # 06 au 12/04/2026
    assert [j.isoformat() for j in jours] == ["2026-04-06", "2026-04-07", "2026-04-08", "2026-04-09", "2026-04-10"]


def test_un_appel_a_faire_liste_les_inscrits_sans_statut(client, pdp_fidele, s2602):
    a = client("f-a").get(url(s2602, "2026-03-09")).json()
    assert (a["etat"], a["revision"], a["restants"], a["aVenir"]) == ("a_faire", 0, 2, False)
    assert [(i["nom"], i["statut"]) for i in a["inscrits"]] == [("KONE", None), ("ZOLA", None)]


@pytest.mark.parametrize("jour", ["2026-03-14", "2026-03-08", "2026-02-30", "hier"])
def test_un_jour_hors_session_est_introuvable(client, pdp_fidele, s2602, jour):
    assert client("f-a").get(url(s2602, jour)).status_code == 404
    assert enregistrer(client("f-a"), s2602, jour, {}).status_code == 404


def test_une_session_inconnue_est_introuvable(client, pdp_fidele, referentiel):
    assert client("f-a").get("/cr-donnees/sessions/99999/appels").status_code == 404
    assert client("f-a").get("/cr-donnees/sessions/abc/appels").status_code == 404


# ── Enregistrement ─────────────────────────────────────────────────────

def test_enregistrer_garde_les_statuts_et_l_auteur(client, pdp_fidele, s2602):
    i = ids(s2602)
    r = enregistrer(client("f-a"), s2602, "2026-03-09", {i["KONE"]: "present"})
    assert r.status_code == 200
    a = r.json()
    assert (a["etat"], a["revision"], a["restants"], a["modifiePar"]) == ("en_cours", 1, 1, "Marie Fictive")
    r = enregistrer(client("f-a"), s2602, "2026-03-09", {i["ZOLA"]: "absent_excuse", i["KONE"]: "retard"}, 1)
    a = r.json()
    assert [i["statut"] for i in a["inscrits"]] == ["retard", "absent_excuse"] and a["restants"] == 0
    assert Presence.objects.count() == 2


def test_un_statut_peut_etre_efface_avant_validation(client, pdp_fidele, s2602):
    i = ids(s2602)
    enregistrer(client("f-a"), s2602, "2026-03-09", {i["KONE"]: "absent"})
    a = enregistrer(client("f-a"), s2602, "2026-03-09", {i["KONE"]: None}, 1).json()
    assert a["restants"] == 2


def test_la_liste_des_jours_suit_l_appel(client, pdp_fidele, s2602):
    i = ids(s2602)
    enregistrer(client("f-a"), s2602, "2026-03-10", {i["KONE"]: "present"})
    jours = {j["jour"]: j for j in client("f-a").get(url(s2602)).json()["jours"]}
    assert (jours["2026-03-10"]["etat"], jours["2026-03-10"]["renseignes"]) == ("en_cours", 1)


@pytest.mark.parametrize("corps", [
    {"statuts": {}},
    {"revision": -1, "statuts": {}},
    {"revision": True, "statuts": {}},
    {"revision": 0},
    {"revision": 0, "statuts": []},
])
def test_un_envoi_mal_forme_est_refuse(client, pdp_fidele, s2602, corps):
    assert client("f-a").put(url(s2602, "2026-03-09"), corps, format="json").status_code == 400
    assert not Appel.objects.exists()


def test_un_statut_inconnu_ou_un_stagiaire_d_une_autre_session_est_refuse(client, pdp_fidele, referentiel, s2602):
    i = ids(s2602)
    assert enregistrer(client("f-a"), s2602, "2026-03-09", {i["KONE"]: "malade"}).status_code == 400
    autre = ids(referentiel["S-2601"])["DUPONT"]
    assert enregistrer(client("f-a"), s2602, "2026-03-09", {autre: "present"}).status_code == 400
    assert not Presence.objects.exists()


def test_une_copie_perimee_est_refusee_avec_la_version_du_serveur(client, pdp_fidele, s2602):
    i = ids(s2602)
    enregistrer(client("f-a"), s2602, "2026-03-09", {i["KONE"]: "present"})
    r = enregistrer(client("adm"), s2602, "2026-03-09", {i["KONE"]: "absent"}, 0)
    assert r.status_code == 409 and r.json()["code"] == "conflit"
    assert r.json()["appel"]["inscrits"][0]["statut"] == "present"


def test_un_jour_a_venir_s_enregistre_sans_se_valider(client, pdp_fidele, s2602, monkeypatch):
    monkeypatch.setattr(module_appel, "aujourdhui", lambda: date(2026, 3, 10))
    i = ids(s2602)
    a = enregistrer(client("f-a"), s2602, "2026-03-11", {i["KONE"]: "present", i["ZOLA"]: "present"}).json()
    assert a["aVenir"] is True
    r = valider(client("f-a"), s2602, "2026-03-11", 1)
    assert r.status_code == 400 and r.json()["code"] == "jour_a_venir"
    assert Appel.objects.get().etat == Appel.EN_COURS
    # Le jour meme se valide.
    enregistrer(client("f-a"), s2602, "2026-03-10", {i["KONE"]: "present", i["ZOLA"]: "retard"})
    assert valider(client("f-a"), s2602, "2026-03-10", 1).status_code == 200


# ── Validation ─────────────────────────────────────────────────────────

def test_valider_un_appel_complet(client, pdp_fidele, s2602):
    i = ids(s2602)
    enregistrer(client("f-a"), s2602, "2026-03-09", {i["KONE"]: "present", i["ZOLA"]: "absent"})
    r = valider(client("f-a"), s2602, "2026-03-09", 1)
    assert r.status_code == 200
    a = r.json()
    assert (a["etat"], a["validePar"]) == ("valide", "Marie Fictive") and a["valideLe"]


def test_un_appel_incomplet_ou_jamais_enregistre_ne_se_valide_pas(client, pdp_fidele, s2602):
    r = valider(client("f-a"), s2602, "2026-03-09", 0)
    assert r.status_code == 400 and r.json()["code"] == "incomplet"
    enregistrer(client("f-a"), s2602, "2026-03-09", {ids(s2602)["KONE"]: "present"})
    r = valider(client("f-a"), s2602, "2026-03-09", 1)
    assert r.status_code == 400 and r.json()["code"] == "incomplet" and r.json()["appel"]["restants"] == 1


def test_valider_une_copie_perimee_est_refuse(client, pdp_fidele, s2602):
    i = ids(s2602)
    enregistrer(client("f-a"), s2602, "2026-03-09", {i["KONE"]: "present", i["ZOLA"]: "present"})
    r = valider(client("f-a"), s2602, "2026-03-09", 0)
    assert r.status_code == 409 and r.json()["code"] == "conflit"


def test_un_appel_valide_ne_se_modifie_plus(client, pdp_fidele, s2602):
    i = ids(s2602)
    enregistrer(client("f-a"), s2602, "2026-03-09", {i["KONE"]: "present", i["ZOLA"]: "present"})
    valider(client("f-a"), s2602, "2026-03-09", 1)
    r = enregistrer(client("f-a"), s2602, "2026-03-09", {i["KONE"]: "absent"}, 1)
    assert r.status_code == 409 and r.json()["code"] == "appel_valide"
    r = valider(client("f-a"), s2602, "2026-03-09", 1)
    assert r.status_code == 409 and r.json()["code"] == "appel_valide"
    assert Presence.objects.get(inscription_id=int(i["KONE"])).statut == "present"


def test_un_appel_valide_garde_la_liste_du_jour(client, pdp_fidele, s2602, referentiel):
    i = ids(s2602)
    enregistrer(client("f-a"), s2602, "2026-03-09", {i["KONE"]: "present", i["ZOLA"]: "present"})
    valider(client("f-a"), s2602, "2026-03-09", 1)
    nouveau = Inscription.objects.create(session=s2602, stagiaire=Inscription.objects.filter(
        session=referentiel["S-2601"]).first().stagiaire)
    valide = client("f-a").get(url(s2602, "2026-03-09")).json()
    assert len(valide["inscrits"]) == 2
    a_faire = client("f-a").get(url(s2602, "2026-03-10")).json()
    assert str(nouveau.pk) in [x["id"] for x in a_faire["inscrits"]]


def test_une_inscription_appelee_ne_disparait_pas_seule_mais_avec_sa_session(client, pdp_fidele, s2602):
    from django.db.models import RestrictedError
    i = ids(s2602)
    enregistrer(client("f-a"), s2602, "2026-03-09", {i["KONE"]: "present"})
    with pytest.raises(RestrictedError):
        Inscription.objects.get(pk=int(i["KONE"])).delete()
    s2602.delete()
    assert not Appel.objects.exists() and not Presence.objects.exists()


# ── Droits (PEP) ───────────────────────────────────────────────────────

def test_chaque_route_demande_le_pdp_avec_les_formateurs(client, pdp_fidele, s2602):
    pdp_fidele.demandes.clear()
    c = client("f-a")
    c.get(url(s2602))
    c.get(url(s2602, "2026-03-09"))
    enregistrer(c, s2602, "2026-03-09", {})
    valider(c, s2602, "2026-03-09", 1)
    vues = [(d["action"], d["attr"]["formateurs"]) for d in pdp_fidele.demandes if d["kind"] == "session_formation"]
    # chaque lecture demande aussi `faire_appel`, pour dire a l'ecran s'il propose la saisie
    assert vues == [("lire_appel", ["f-a"]), ("faire_appel", ["f-a"]), ("lire_appel", ["f-a"]),
                    ("faire_appel", ["f-a"]), ("faire_appel", ["f-a"]), ("faire_appel", ["f-a"])]


def test_negatif_un_formateur_d_une_autre_session_n_a_aucun_acces(client, pdp_fidele, s2602):
    c = client("f-b")
    assert c.get(url(s2602)).status_code == 403
    assert c.get(url(s2602, "2026-03-09")).status_code == 403
    assert enregistrer(c, s2602, "2026-03-09", {}).status_code == 403
    assert valider(c, s2602, "2026-03-09", 0).status_code == 403
    assert not Appel.objects.exists()


@pytest.mark.parametrize("lecteur", ["lect", "tech"])
def test_negatif_lecteur_et_superadmin_lisent_sans_ecrire(client, pdp_fidele, s2602, lecteur):
    c = client(lecteur)
    assert c.get(url(s2602, "2026-03-09")).status_code == 200
    assert enregistrer(c, s2602, "2026-03-09", {ids(s2602)["KONE"]: "present"}).status_code == 403
    assert valider(c, s2602, "2026-03-09", 0).status_code == 403
    assert not Appel.objects.exists()


def test_l_administrateur_du_referentiel_fait_l_appel(client, pdp_fidele, s2602):
    i = ids(s2602)
    r = enregistrer(client("adm"), s2602, "2026-03-09", {i["KONE"]: "present", i["ZOLA"]: "present"})
    assert r.status_code == 200
    assert valider(client("adm"), s2602, "2026-03-09", 1).json()["validePar"] == "Admin DEV1"


def test_negatif_un_anonyme_est_refuse(anonyme, s2602):
    assert anonyme.get(url(s2602)).status_code in (401, 403)


# ── Revue L3 : droits affiches, fuseau, absents, week-end ──────────────

@pytest.mark.parametrize("qui,peut", [("f-a", True), ("adm", True), ("lect", False), ("tech", False)])
def test_la_lecture_dit_si_l_utilisateur_peut_faire_l_appel(client, pdp_fidele, s2602, qui, peut):
    c = client(qui)
    assert c.get(url(s2602)).json()["peutFaire"] is peut
    assert c.get(url(s2602, "2026-03-09")).json()["peutFaire"] is peut


def test_le_jour_courant_suit_le_fuseau_des_sites(settings, monkeypatch):
    from datetime import datetime, timezone as tz
    from django.utils import timezone
    monkeypatch.setattr(timezone, "now", lambda: datetime(2026, 3, 9, 23, 30, tzinfo=tz.utc))
    settings.CR_FUSEAU_APPEL = "Africa/Douala"  # UTC+1 : deja le 10
    assert module_appel.aujourdhui() == date(2026, 3, 10)
    settings.CR_FUSEAU_APPEL = "UTC"
    assert module_appel.aujourdhui() == date(2026, 3, 9)


def test_un_stagiaire_marque_absent_arrive_absent_et_le_reste_a_la_validation(client, pdp_fidele, s2602):
    i = ids(s2602)
    Inscription.objects.filter(pk=int(i["ZOLA"])).update(absent=True)
    a = client("f-a").get(url(s2602, "2026-03-09")).json()
    assert [(x["nom"], x["statut"]) for x in a["inscrits"]] == [("KONE", None), ("ZOLA", "absent")]
    assert a["restants"] == 1
    jour = next(j for j in client("f-a").get(url(s2602)).json()["jours"] if j["jour"] == "2026-03-09")
    assert (jour["inscrits"], jour["renseignes"]) == (2, 1)
    enregistrer(client("f-a"), s2602, "2026-03-09", {i["KONE"]: "present"})
    v = valider(client("f-a"), s2602, "2026-03-09", 1)
    assert v.status_code == 200
    assert {x["nom"]: x["statut"] for x in v.json()["inscrits"]} == {"KONE": "present", "ZOLA": "absent"}
    assert Presence.objects.get(inscription_id=int(i["ZOLA"])).statut == "absent"


def test_un_statut_saisi_prime_sur_le_marquage_absent(client, pdp_fidele, s2602):
    i = ids(s2602)
    Inscription.objects.filter(pk=int(i["ZOLA"])).update(absent=True)
    enregistrer(client("f-a"), s2602, "2026-03-09", {i["KONE"]: "present", i["ZOLA"]: "retard"})
    v = valider(client("f-a"), s2602, "2026-03-09", 1).json()
    assert {x["nom"]: x["statut"] for x in v["inscrits"]} == {"KONE": "present", "ZOLA": "retard"}


def test_une_session_de_week_end_garde_un_jour_d_appel(referentiel):
    s = referentiel["S-2602"]
    s.debut, s.fin = date(2026, 3, 14), date(2026, 3, 15)  # samedi et dimanche
    assert module_appel.jours_d_appel(s) == [date(2026, 3, 14)]  # comme jours_retenus : un jour au moins


def test_la_liste_compte_les_inscrits_du_jour_valide(client, pdp_fidele, s2602, referentiel):
    i = ids(s2602)
    enregistrer(client("f-a"), s2602, "2026-03-09", {i["KONE"]: "present", i["ZOLA"]: "present"})
    valider(client("f-a"), s2602, "2026-03-09", 1)
    Inscription.objects.create(session=s2602, stagiaire=Inscription.objects.filter(
        session=referentiel["S-2601"]).first().stagiaire)
    jours = {j["jour"]: j for j in client("f-a").get(url(s2602)).json()["jours"]}
    assert (jours["2026-03-09"]["inscrits"], jours["2026-03-09"]["renseignes"]) == (2, 2)
    assert jours["2026-03-10"]["inscrits"] == 3


# ── Correction de la session pendant l'appel (T4) ──────────────────────

def test_un_jour_retire_des_dates_entre_temps_est_refuse(client, pdp_fidele, s2602, monkeypatch):
    # Dates corrigees par l'administration entre la lecture et l'ecriture : le 09/03 n'en fait plus partie.
    monkeypatch.setattr(module_appel, "verrouiller_session", lambda pk: [(date(2026, 3, 10), date(2026, 3, 13))])
    r = enregistrer(client("f-a"), s2602, "2026-03-09", {ids(s2602)["KONE"]: "present"})
    assert r.status_code == 409 and r.json()["code"] == "dates"
    assert not Appel.objects.filter(session=s2602).exists()


def test_un_stagiaire_retire_entre_temps_fait_refuser_l_appel(client, pdp_fidele, s2602, monkeypatch):
    # Inscription retiree par l'administration entre la lecture et l'ecriture.
    monkeypatch.setattr(module_appel, "_inscrits_vivants", lambda session: {})
    r = enregistrer(client("f-a"), s2602, "2026-03-09", {ids(s2602)["KONE"]: "present"})
    assert r.status_code == 409 and r.json()["code"] == "conflit"
    assert not Presence.objects.exists()
