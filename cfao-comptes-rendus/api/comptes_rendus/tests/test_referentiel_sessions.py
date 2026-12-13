"""Sessions du referentiel : liste filtree par droits, detail, absences, etat, avancement.

Les droits passent par `pdp_fidele`, un PDP qui reprend les regles des policies Cerbos.
"""
from datetime import date, timedelta

import pytest

from comptes_rendus import referentiel as ref
from comptes_rendus import stockage
from comptes_rendus.models import Inscription, Session

LISTE = "/cr-donnees/sessions"


def numeros(reponse):
    return sorted(s["codeSession"] for s in reponse.json()["sessions"])


# ── Liste et droits ────────────────────────────────────────────────────

def test_un_formateur_ne_voit_que_ses_sessions(client, pdp_fidele, referentiel):
    r = client("f-a").get(LISTE)
    assert r.status_code == 200 and numeros(r) == ["S-2601", "S-2602"]
    assert numeros(client("f-b").get(LISTE)) == ["S-2603"]
    assert numeros(client("f-c").get(LISTE)) == []


def test_lecteur_administrateur_et_superadmin_voient_tout(client, pdp_fidele, referentiel):
    for identifiant in ("lect", "adm", "tech"):
        assert numeros(client(identifiant).get(LISTE)) == ["S-2601", "S-2602", "S-2603"]


def test_la_liste_demande_list_puis_read_par_session(client, pdp_fidele, referentiel):
    pdp_fidele.demandes.clear()
    client("f-a").get(LISTE)
    sessions = [d for d in pdp_fidele.demandes if d["kind"] == "session_formation"]
    assert (sessions[0]["action"], sessions[0]["id"]) == ("list", "*")
    lectures = [d for d in sessions[1:] if d["action"] == "read"]
    assert len(lectures) == 3 and all(d["action"] in ("read", "rediger") for d in sessions[1:])
    par_numero = {str(s.pk): n for n, s in referentiel.items()}
    animateurs = {par_numero[d["id"]]: d["attr"]["formateurs"] for d in lectures}
    assert animateurs == {"S-2601": ["f-a"], "S-2602": ["f-a"], "S-2603": ["f-b"]}


def test_la_liste_dit_quelles_sessions_on_peut_rediger(client, pdp_fidele, referentiel):
    def redigeables(identifiant):
        return sorted(s["codeSession"] for s in client(identifiant).get(LISTE).json()["sessions"] if s["peutRediger"])
    assert redigeables("f-a") == ["S-2601", "S-2602"]
    # Formateur et lecteur : il voit tout, mais ne redige que ses sessions.
    assert numeros(client("fl").get(LISTE)) == ["S-2601", "S-2602", "S-2603"]
    assert redigeables("fl") == [n for n, s in sorted(referentiel.items()) if "fl" in ref.formateurs_ids(s)]
    for identifiant in ("lect", "adm", "tech"):
        assert redigeables(identifiant) == []


def test_rediger_sans_lire_ne_montre_pas_la_session(client, pdp_fidele, referentiel):
    # Le code ne compte pas sur la policy (rediger implique read) : sans
    # « read », la session reste cachee, meme si « rediger » est accorde.
    pdp_fidele.reponse = lambda principal, resource, action: (
        action != "read" if resource["kind"] == "session_formation" else True)
    r = client("f-a").get(LISTE)
    assert r.status_code == 200 and r.json()["sessions"] == []


def test_la_liste_est_refusee_a_un_role_sans_droit(client, pdp_fidele, referentiel):
    pdp_fidele.reponse = lambda principal, resource, action: False
    assert client("f-a").get(LISTE).status_code == 403


def test_une_session_est_decrite_pour_le_portail(client, pdp_fidele, referentiel):
    s = client("adm").get(LISTE).json()["sessions"]
    a = next(x for x in s if x["codeSession"] == "S-2601")
    assert a["id"] == str(referentiel["S-2601"].pk)
    assert (a["codeFormation"], a["moduleFormation"], a["marque"]) == ("ABC-101", "Diagnostic moteur fictif", "Toyota")
    assert (a["paysHote"], a["lieu"], a["debut"], a["fin"]) == ("Cameroun", "Douala, Cameroun", "2026-02-02", "2026-02-04")
    assert a["formateur"] == "Marie FICTIVE, Jean INCONNU"
    assert a["formateurs"] == [{"nom": "Marie FICTIVE", "id": "f-a", "externe": False},
                              {"nom": "Jean INCONNU", "id": "", "externe": True}]
    assert (a["seuil"], a["completion"]) == (70, 0)
    assert [(p["nom"], p["prenom"], p["absent"], p["present"]) for p in a["participants"]] == [
        ("DUPONT", "Alice", False, True), ("DURAND", "Bob", True, False)]
    sans_reference = next(x for x in s if x["codeSession"] == "S-2602")
    assert sans_reference["codeFormation"] == "" and sans_reference["moduleFormation"] == "Freinage fictif"


# ── Filtres ────────────────────────────────────────────────────────────

@pytest.mark.parametrize("parametres,attendu", [
    ({"q": "diagnostic"}, ["S-2601"]),
    ({"q": "DIAGNOSTIC MOTEUR"}, ["S-2601"]),
    ({"q": "s-2602"}, ["S-2602"]),
    ({"q": "libreville"}, ["S-2603"]),
    ({"q": "abc-10"}, ["S-2601", "S-2603"]),
    ({"q": "abidjan"}, ["S-2602"]),
    ({"q": "introuvable"}, []),
    ({"pays": "Cameroun"}, ["S-2601"]),
    ({"pays": "cote d'ivoire"}, ["S-2602"]),
    ({"pays": "RCI"}, ["S-2602"]),
    ({"marque": "toyota"}, ["S-2601", "S-2603"]),
    ({"marque": "TOYÔTA "}, ["S-2601", "S-2603"]),
    ({"marque": "Suzuki"}, []),
    ({"mois": "2026-02"}, ["S-2601"]),
    ({"mois": "2026-03"}, ["S-2602"]),
    ({"mois": "2026-04"}, ["S-2603"]),
    ({"mois": "2026-05"}, []),
    ({"formateur": "f-a"}, ["S-2601", "S-2602"]),
    ({"formateur": "paul"}, ["S-2603"]),
    ({"formateur": "jean inconnu"}, ["S-2601"]),
    ({"marque": "toyota", "mois": "2026-04"}, ["S-2603"]),
])
def test_filtres_de_la_liste(client, pdp_fidele, referentiel, parametres, attendu):
    r = client("adm").get(LISTE, parametres)
    assert r.status_code == 200 and numeros(r) == attendu


def test_le_filtre_ne_contourne_pas_les_droits(client, pdp_fidele, referentiel):
    assert numeros(client("f-a").get(LISTE, {"formateur": "paul"})) == []
    assert numeros(client("f-a").get(LISTE, {"marque": "toyota"})) == ["S-2601"]


def test_une_session_a_cheval_sur_deux_mois_est_dans_les_deux(client, pdp_fidele, referentiel):
    Session.objects.filter(numero="S-2601").update(debut=date(2026, 1, 30), fin=date(2026, 2, 3))
    assert numeros(client("adm").get(LISTE, {"mois": "2026-01"})) == ["S-2601"]
    assert numeros(client("adm").get(LISTE, {"mois": "2026-02"})) == ["S-2601"]


@pytest.mark.parametrize("mois", ["2026", "2026-13", "26-01", "abcd-ef", "2026-1"])
def test_un_mois_invalide_est_refuse(client, pdp_fidele, referentiel, mois):
    assert client("adm").get(LISTE, {"mois": mois}).status_code == 400


def test_la_marque_vient_de_la_formation_donc_manque_sans_reference(client, pdp_fidele, referentiel):
    # S-2602 n'a pas de Reference dans le fichier : pas de formation, donc pas de marque.
    s = client("adm").get(f"{LISTE}/{referentiel['S-2602'].pk}").json()
    assert (s["codeFormation"], s["marque"]) == ("", "")


# ── Detail ─────────────────────────────────────────────────────────────

def test_le_detail_d_une_session_suit_le_droit_de_lecture(client, pdp_fidele, referentiel):
    url = f"{LISTE}/{referentiel['S-2601'].pk}"
    assert client("f-a").get(url).json()["codeSession"] == "S-2601"
    assert client("lect").get(url).status_code == 200
    assert client("f-b").get(url).status_code == 403
    assert client("f-c").get(url).status_code == 403


def test_le_detail_d_une_session_inconnue_est_introuvable(client, pdp_fidele, referentiel):
    assert client("adm").get(f"{LISTE}/99999").status_code == 404
    assert client("adm").get(f"{LISTE}/abc").status_code == 404


# ── Absences ───────────────────────────────────────────────────────────

def url_absence(referentiel, numero="S-2601", nom="DUPONT"):
    s = referentiel[numero]
    return f"{LISTE}/{s.pk}/inscriptions/{Inscription.objects.get(session=s, stagiaire__nom=nom).pk}"


def test_un_formateur_marque_un_absent_sur_sa_session(client, pdp_fidele, referentiel):
    r = client("f-a").patch(url_absence(referentiel), {"absent": True}, format="json")
    assert r.status_code == 200 and r.json()["absent"] is True and r.json()["present"] is False
    assert Inscription.objects.get(stagiaire__nom="DUPONT").absent is True
    r = client("f-a").patch(url_absence(referentiel), {"absent": False}, format="json")
    assert r.json()["present"] is True and Inscription.objects.get(stagiaire__nom="DUPONT").absent is False


def test_l_administrateur_marque_un_absent_sur_toute_session(client, pdp_fidele, referentiel):
    r = client("adm").patch(url_absence(referentiel, "S-2603", "MARTIN"), {"absent": True}, format="json")
    assert r.status_code == 200


@pytest.mark.parametrize("identifiant", ["f-b", "f-c", "lect", "tech"])
def test_absence_refusee_hors_de_ses_sessions(client, pdp_fidele, referentiel, identifiant):
    r = client(identifiant).patch(url_absence(referentiel), {"absent": True}, format="json")
    assert r.status_code == 403
    assert Inscription.objects.get(stagiaire__nom="DUPONT").absent is False


@pytest.mark.parametrize("valeur", ["oui", 1, None, "true"])
def test_l_absence_doit_etre_un_booleen(client, pdp_fidele, referentiel, valeur):
    r = client("f-a").patch(url_absence(referentiel), {"absent": valeur}, format="json")
    assert r.status_code == 400 and Inscription.objects.get(stagiaire__nom="DUPONT").absent is False


def test_absence_d_un_stagiaire_d_une_autre_session_ou_inconnu(client, pdp_fidele, referentiel):
    autre = Inscription.objects.get(session=referentiel["S-2603"]).pk
    s = referentiel["S-2601"].pk
    assert client("f-a").patch(f"{LISTE}/{s}/inscriptions/{autre}", {"absent": True}, format="json").status_code == 404
    assert client("f-a").patch(f"{LISTE}/{s}/inscriptions/99999", {"absent": True}, format="json").status_code == 404
    assert client("f-a").patch(f"{LISTE}/99999/inscriptions/1", {"absent": True}, format="json").status_code == 404
    assert client("f-a").patch(f"{LISTE}/{s}/inscriptions/x", {"absent": True}, format="json").status_code == 404


# ── Etat du referentiel ────────────────────────────────────────────────

def test_l_etat_dit_si_le_referentiel_est_vide(client, pdp_fidele):
    assert client("adm").get("/cr-donnees/referentiel/etat").json() == {"vide": True}


def test_l_etat_apres_import(client, pdp_fidele, referentiel):
    assert client("f-a").get("/cr-donnees/referentiel/etat").json() == {"vide": False}


def test_l_etat_est_refuse_sans_droit_de_liste(client, pdp_fidele, referentiel):
    pdp_fidele.reponse = lambda principal, resource, action: False
    assert client("f-a").get("/cr-donnees/referentiel/etat").status_code == 403


# ── Avancement et statut ───────────────────────────────────────────────

def contenu_complet(ident="1", jours=3):
    """Un compte rendu entierement rempli, dans la forme que l'ecran enregistre."""
    idents = [ident] if isinstance(ident, str) else list(ident)
    textes = {"bilan.points": "ok", "bilan.forme": "libre"}
    textes.update({f"fiche-{i}.appreciation": "Bon travail." for i in idents})
    photos = {"objectifs": [{"id": "p0"}]}
    photos.update({f"jour-{n}": [{"id": f"p{n}"}] for n in range(1, jours + 1)})
    return {"type": "formation", "nbJours": jours,
            "participants": [{"id": i, "present": True, "entreeBrut": "10", "sortieTheoBrut": "12,5",
                              "sortiePratBrut": "14"} for i in idents],
            "objectifs": [{"texte": "Diagnostiquer"}],
            "jours": {str(n): {"thematiques": ["Moteur"], "forts": ["Implication"], "ameliorations": ["Ponctualité"]}
                      for n in range(1, jours + 1)},
            "photos": photos, "textes": textes,
            "satisfaction": {i: {"formation": 4, "accueil": 5} for i in idents}}


def pct(minutes_manquantes, total):
    return round(100 * (total - minutes_manquantes) / total)


def test_l_exemple_de_l_etude_totalise_130_minutes():
    # 5 jours, 12 presents : journees 46 %, commentaires 18 %, notes 14 %,
    # appreciation et bilan 12 %, objectifs 10 %.
    c = contenu_complet([str(i) for i in range(12)], jours=5)
    assert ref.temps_estime(c) == (130, 130)
    assert ref.completion(c) == 100
    assert ref.completion({**c, "jours": {}, "photos": {"objectifs": [{"id": "p0"}]}}) == pct(60, 130)


def test_chaque_element_pese_son_temps():
    c = contenu_complet(jours=3)  # total : 13 + 3 x 12 + 1 x 3,5 + 15 = 67,5 min
    total = ref.temps_estime(c)[1]
    assert total == 67.5 and ref.completion(c) == 100
    assert ref.completion({**c, "objectifs": []}) == pct(10, total)
    assert ref.completion({**c, "photos": {k: v for k, v in c["photos"].items() if k != "objectifs"}}) == pct(3, total)
    assert ref.completion({**c, "satisfaction": {}}) == pct(5, total)
    assert ref.completion({**c, "textes": {"bilan.forme": "libre", "fiche-1.appreciation": "ok"}}) == pct(10, total)
    assert ref.completion({**c, "textes": {"bilan.points": "ok"}}) == pct(2, total)
    assert ref.completion({}) == 0 and ref.completion(None) == 0 and ref.completion("x") == 0


def test_un_reste_minime_ne_s_arrondit_pas_a_100():
    c = contenu_complet([str(i) for i in range(12)], jours=5)
    c["participants"][0]["entreeBrut"] = ""
    assert ref.completion(c) == 99


def test_une_note_hors_bareme_ou_illisible_ne_compte_pas():
    c = contenu_complet(jours=1)  # total : 13 + 12 + 3,5 + 15 = 43,5 min
    total = ref.temps_estime(c)[1]
    for brut in ("31", "-1", "abc", ""):
        c["participants"][0]["entreeBrut"] = brut
        assert ref.temps_estime(c)[0] == total - 0.5, brut
    c["participants"][0]["entreeBrut"] = "45"
    assert ref.temps_estime({**c, "baremes": {"entreeTheorique": 50}})[0] == total
    c["participants"][0]["entreeBrut"] = "95"
    assert ref.temps_estime({**c, "notesEnPourcentage": True})[0] == total


def test_le_choix_du_bilan_ne_compte_pas_comme_texte():
    c = {"textes": {"bilan.forme": "libre"}}
    assert ref.completion(c) == 0


def test_une_journee_n_est_faite_que_complete():
    c = contenu_complet(jours=3)
    total = ref.temps_estime(c)[1]
    c["jours"]["3"] = {**c["jours"]["3"], "ameliorations": [" "]}
    assert ref.completion(c) == pct(10, total)
    # La duree retenue pour la session prime sur celle du brouillon.
    assert ref.completion(c, jours=2) == 100
    # Sans duree connue, une journee est attendue.
    sans_nb = {k: v for k, v in c.items() if k != "nbJours"}
    assert ref.completion(sans_nb) == 100


def test_un_ancien_brouillon_en_texte_libre_compte_encore():
    c = {"textes": {"objectifs.objectifs": "ok", "jour-1.theme": "ok"}, "nbJours": 1}
    assert ref.temps_estime(c) == (20, 40)


def test_un_absent_n_est_pas_attendu():
    c = contenu_complet()
    total = ref.temps_estime(c)[1]
    c["participants"].append({"id": "2", "present": False})
    assert ref.completion(c) == 100
    c["participants"][1]["present"] = True
    # Ses trois notes, son commentaire et sa satisfaction manquent.
    assert ref.temps_estime(c) == (total - 5, total + 3.5)


def test_une_certification_compte_les_notes_de_modules():
    c = contenu_complet()
    c["type"] = "certification"
    total = ref.temps_estime(c)[1]
    assert ref.completion(c) == pct(1.5, total)
    c["participants"][0]["notesModules"] = {"m1": "", "m2": "15"}
    assert ref.completion(c) == 100


def test_une_partie_ecartee_a_la_structure_ne_compte_pas():
    c = contenu_complet(jours=3)  # 67,5 min, dont objectifs 13, journees 36, notes 1,5, commentaire 2, appreciation 5, bilan 10
    ecarte = lambda *ids: {**c, "parties": {i: False for i in ids}}
    assert ref.temps_estime(ecarte("objectifs")) == (54.5, 54.5)
    assert ref.temps_estime(ecarte("deroule")) == (31.5, 31.5)
    assert ref.temps_estime(ecarte("bilan"))[1] == 57.5
    assert ref.temps_estime(ecarte("fiches"))[1] == 65.5            # les notes restent : les resultats s'en servent
    assert ref.temps_estime(ecarte("resultats"))[1] == 62.5         # les notes restent : les fiches s'en servent
    assert ref.temps_estime(ecarte("resultats", "fiches"))[1] == 59
    # Le travail d'une partie ecartee ne fait pas monter le % ; une partie retenue manquante, si.
    vide = {**ecarte("objectifs", "deroule", "resultats", "fiches"), "textes": {}}
    assert ref.completion(vide, 3) == 0 and ref.completion({**vide, "textes": {"bilan.points": "ok"}}, 3) == 100
    # Comme l'ecran : `true` ou absent = retenue.
    assert ref.temps_estime({**c, "parties": {"objectifs": True}}) == ref.temps_estime(c)
    assert ref.temps_estime({**c, "parties": "x"}) == ref.temps_estime(c)
    tout = {"parties": {i: False for i in ("objectifs", "deroule", "resultats", "bilan", "fiches")}}
    assert ref.temps_estime(tout, 2) == (0, 0) and ref.completion(tout, 2) == 100


def test_un_bareme_douteux_cede_au_bareme_par_defaut():
    for douteux in (True, False, float("inf"), float("nan"), "1e1", "40", 0, -5, None, [40]):
        assert ref._baremes({"baremes": {"entreeTheorique": douteux}}) == ref.BAREMES, douteux
    assert ref._baremes({"baremes": {"entreeTheorique": 40.5, "inconnu": 9}}) == {**ref.BAREMES, "entreeTheorique": 40.5}
    assert ref._baremes({"baremes": "x"}) == ref.BAREMES
    assert ref._baremes({"notesEnPourcentage": True}) == {k: 100 for k in ref.BAREMES}


def test_le_statut_depend_de_la_validation_de_l_avancement_et_de_la_date():
    # La date passee est celle du debut de la session (D17, maquette v6 ; docs/DECISIONS.md).
    hier, demain = date(2026, 5, 9), date(2026, 5, 11)
    jour = date(2026, 5, 10)
    assert ref.statut(0, False, demain, jour) == "a_venir"
    assert ref.statut(0, False, jour, jour) == "a_rediger"
    assert ref.statut(0, False, hier, jour) == "a_rediger"
    assert ref.statut(40, False, hier, jour) == "en_cours"
    assert ref.statut(40, False, demain, jour) == "en_cours"
    assert ref.statut(100, False, hier, jour) == "en_cours"
    assert ref.statut(100, True, hier, jour) == "termine"
    # Decision B2 : produit complet a l'ecran (`termineLe`) = termine, quel que soit le %.
    assert ref.statut(40, True, hier, jour) == "termine"
    assert ref.statut(0, True, demain, jour) == "termine"


def lier(owner, session, contenu, suffixe=""):
    stockage.ecrire(owner, f"cr-{owner}-{session.pk}{suffixe}", {**contenu, "sessionId": str(session.pk)})


def test_le_statut_d_une_session_suit_les_brouillons(client, pdp_fidele, referentiel):
    aujourd_hui = date.today()
    futur, passe = referentiel["S-2601"], referentiel["S-2602"]
    Session.objects.filter(pk=futur.pk).update(debut=aujourd_hui + timedelta(days=5), fin=aujourd_hui + timedelta(days=7))
    Session.objects.filter(pk=passe.pk).update(debut=aujourd_hui - timedelta(days=9), fin=aujourd_hui - timedelta(days=5))
    par_numero = lambda: {s["codeSession"]: s for s in client("adm").get(LISTE).json()["sessions"]}
    avant = par_numero()
    assert avant["S-2601"]["statut"] == "a_venir" and avant["S-2602"]["statut"] == "a_rediger"
    lier("f-a", passe, {"textes": {"objectifs.objectifs": "ok"}})
    apres = par_numero()
    passe.refresh_from_db()  # ses dates viennent de changer
    attendu = ref.completion({"textes": {"objectifs.objectifs": "ok"}}, ref.jours_retenus(passe))
    assert 0 < attendu < 100
    assert apres["S-2602"]["statut"] == "en_cours" and apres["S-2602"]["completion"] == attendu
    inscrits = [str(i.pk) for i in passe.inscriptions.all()]
    complet = {**contenu_complet(inscrits, jours=ref.jours_retenus(passe)), "termineLe": "2026-01-01"}
    lier("f-a", passe, complet, "-bis")
    fini = par_numero()["S-2602"]
    assert (fini["statut"], fini["completion"]) == ("termine", 100)


def test_un_compte_rendu_termine_l_emporte_sur_un_brouillon_plus_rempli(client, pdp_fidele, referentiel):
    s = referentiel["S-2601"]
    lier("f-a", s, {"textes": {"objectifs.objectifs": "ok"}, "termineLe": "2026-01-01"})
    lier("f-b", s, {"textes": {"objectifs.objectifs": "ok", "bilan.points": "ok"}})
    fiche = client("adm").get(f"{LISTE}/{s.pk}").json()
    assert fiche["statut"] == "termine"
    assert fiche["completion"] == ref.completion({"textes": {"objectifs.objectifs": "ok"}}, ref.jours_retenus(s))


def test_le_brouillon_le_plus_avance_est_retenu(client, pdp_fidele, referentiel):
    s = referentiel["S-2601"]
    lier("f-a", s, {"textes": {"objectifs.objectifs": "ok"}})
    plus_avance = {"textes": {"objectifs.objectifs": "ok", "bilan.points": "ok"}}
    lier("f-b", s, plus_avance)
    assert client("adm").get(f"{LISTE}/{s.pk}").json()["completion"] == ref.completion(plus_avance, ref.jours_retenus(s))


def test_un_brouillon_manuel_ou_d_une_autre_session_ne_compte_pas(client, pdp_fidele, referentiel):
    s, autre = referentiel["S-2601"], referentiel["S-2603"]
    stockage.ecrire("f-a", "manuel-1", {"sessionId": "manuel-1", "textes": {"objectifs.objectifs": "ok"}})
    lier("f-b", autre, {"textes": {"objectifs.objectifs": "ok"}})
    assert client("adm").get(f"{LISTE}/{s.pk}").json()["completion"] == 0


# ── Droits en lot et filtres en base ───────────────────────────────────

def test_la_liste_interroge_le_pdp_une_fois_par_lot_et_non_par_session(client, pdp_fidele, referentiel):
    pdp_fidele.lots.clear()
    assert numeros(client("f-a").get(LISTE)) == ["S-2601", "S-2602"]
    # Une demande « list », puis une seule pour « read » et « rediger »
    # sur les trois sessions.
    assert pdp_fidele.lots == [1, 3]


def test_le_lot_porte_les_formateurs_de_chaque_session(client, pdp_fidele, referentiel):
    pdp_fidele.demandes.clear()
    client("f-b").get(LISTE)
    lectures = {d["id"]: d["attr"]["formateurs"] for d in pdp_fidele.demandes
                if d["kind"] == "session_formation" and d["action"] == "read"}
    assert lectures == {str(referentiel["S-2601"].pk): ["f-a"], str(referentiel["S-2602"].pk): ["f-a"],
                        str(referentiel["S-2603"].pk): ["f-b"]}


def test_un_pdp_en_panne_refuse_la_liste_filtree(client, pdp_fidele, referentiel, monkeypatch):
    from core.authz import cerbos
    monkeypatch.setattr(cerbos, "check_resources", lambda principal, resources, action:
                        {str(r["id"]): action == "list" for r in resources})
    monkeypatch.setattr(cerbos, "check_resources_actions", lambda principal, resources, actions:
                        {str(r["id"]): dict.fromkeys(actions, False) for r in resources})
    r = client("lect").get(LISTE)
    assert r.status_code == 200 and numeros(r) == []


def test_les_filtres_mois_et_marque_restreignent_les_sessions_soumises_au_pdp(client, pdp_fidele, referentiel):
    pdp_fidele.lots.clear()
    client("adm").get(LISTE, {"marque": "TOYOTA", "mois": "2026-04"})
    assert pdp_fidele.lots == [1, 1]
    assert numeros(client("adm").get(LISTE, {"marque": "TOYOTA"})) == ["S-2601", "S-2603"]


@pytest.mark.parametrize("mois", ["0000-01", "9999-12", "0000-12"])
def test_une_annee_hors_bornes_est_refusee_sans_erreur_serveur(client, pdp_fidele, referentiel, mois):
    assert client("adm").get(LISTE, {"mois": mois}).status_code == 400


def test_la_duree_d_une_session_trop_longue_est_bornee_pour_l_avancement(client, pdp_fidele, referentiel):
    # S-2603 dure 7 jours ; le compte rendu n'en a que 5.
    s = referentiel["S-2603"]
    assert s.jours == 7 and ref.jours_retenus(s) == 5
    inscrit = str(s.inscriptions.get().pk)
    contenu = contenu_complet(inscrit, jours=5)
    contenu["termineLe"] = "2026-04-13"
    lier("f-b", s, contenu)
    assert client("adm").get(f"{LISTE}/{s.pk}").json()["completion"] == 100
