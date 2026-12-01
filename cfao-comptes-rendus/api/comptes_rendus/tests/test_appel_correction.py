"""Appel quotidien (L4) : correction d'un appel valide et justificatif d'absence.

Meme session fictive que L3 : S-2602 (formateur f-a, inscrits Kone et Zola).
Les photos vont dans un dossier temporaire (voir `conftest.py`).
"""
import io

import pytest
from PIL import Image

import photos
from comptes_rendus import appel as appel_module
from comptes_rendus.models import Appel, HistoriqueAppel, HistoriqueEnAjoutSeul, Inscription, Photo, Presence

JOUR = "2026-03-09"


@pytest.fixture
def s2602(referentiel):
    return referentiel["S-2602"]


def url(session, jour=JOUR, suffixe=""):
    return f"/cr-donnees/sessions/{session.pk}/appels/{jour}{suffixe}"


def ids(session):
    return {i.stagiaire.nom: str(i.pk) for i in Inscription.objects.filter(session=session).select_related("stagiaire")}


def png(couleur=(200, 30, 30), taille=(40, 30)):
    tampon = io.BytesIO()
    Image.new("RGB", taille, couleur).save(tampon, "PNG")
    return tampon.getvalue()


@pytest.fixture
def valide(client, pdp_fidele, s2602):
    """Un appel valide le 09/03 : KONE absent, ZOLA present (revision 1)."""
    i = ids(s2602)
    c = client("f-a")
    c.put(url(s2602), {"revision": 0, "statuts": {i["KONE"]: "absent", i["ZOLA"]: "present"}}, format="json")
    r = c.post(url(s2602, suffixe="/validation"), {"revision": 1}, format="json")
    assert r.status_code == 200
    return i


def corriger(c, session, statuts, motif="Erreur de saisie", revision=1, jour=JOUR):
    return c.post(url(session, jour, "/correction"), {"revision": revision, "statuts": statuts, "motif": motif},
                  format="json")


def deposer(c, session, inscription, donnees=None, jour=JOUR):
    return c.put(url(session, jour, f"/justificatifs/{inscription}"),
                 data=png() if donnees is None else donnees, content_type="image/png")


def retirer(c, session, inscription, jour=JOUR):
    return c.delete(url(session, jour, f"/justificatifs/{inscription}"))


def lire_image(c, session, inscription, jour=JOUR):
    return c.get(url(session, jour, f"/justificatifs/{inscription}.jpg"))


# ── Correction ─────────────────────────────────────────────────────────

def test_corriger_change_le_statut_garde_l_appel_valide_et_trace(client, pdp_fidele, s2602, valide):
    r = corriger(client("f-a"), s2602, {valide["KONE"]: "retard"}, "  Arrive a 10 h  ")
    assert r.status_code == 200
    a = r.json()
    assert (a["etat"], a["revision"]) == ("valide", 2)
    assert {x["nom"]: x["statut"] for x in a["inscrits"]} == {"KONE": "retard", "ZOLA": "present"}
    assert a["modifiePar"] == "Marie Fictive" and a["validePar"] == "Marie Fictive"
    assert len(a["historique"]) == 1
    h = a["historique"][0]
    assert (h["type"], h["auteur"], h["motif"]) == ("correction", "Marie Fictive", "Arrive a 10 h")
    assert h["changements"] == [{"inscription": valide["KONE"], "nom": "KONE Zoé", "avant": "absent", "apres": "retard"}]
    assert Appel.objects.get().etat == Appel.VALIDE
    assert HistoriqueAppel.objects.count() == 1


def test_une_lecture_sans_historique_le_donne_vide(client, pdp_fidele, s2602):
    a = client("f-a").get(url(s2602)).json()
    assert a["historique"] == [] and all(x["justificatif"] is None for x in a["inscrits"])


def test_la_correction_d_un_appel_en_cours_est_refusee(client, pdp_fidele, s2602):
    i = ids(s2602)
    c = client("f-a")
    c.put(url(s2602), {"revision": 0, "statuts": {i["KONE"]: "absent"}}, format="json")
    r = corriger(c, s2602, {i["KONE"]: "present"})
    assert r.status_code == 409 and r.json()["code"] == "pas_valide"
    assert r.json()["appel"]["etat"] == "en_cours"
    assert Presence.objects.get().statut == "absent"
    assert not HistoriqueAppel.objects.exists()


def test_la_correction_d_un_jour_sans_appel_est_refusee(client, pdp_fidele, s2602):
    r = corriger(client("f-a"), s2602, {"1": "present"}, revision=0)
    assert r.status_code == 409 and r.json()["code"] == "pas_valide"


def test_la_correction_d_un_jour_hors_session_est_introuvable(client, pdp_fidele, s2602, valide):
    assert corriger(client("f-a"), s2602, {valide["KONE"]: "retard"}, jour="2026-03-14").status_code == 404


def test_une_copie_perimee_n_est_pas_corrigee(client, pdp_fidele, s2602, valide):
    r = corriger(client("f-a"), s2602, {valide["KONE"]: "retard"}, revision=0)
    assert r.status_code == 409 and r.json()["code"] == "conflit"
    assert r.json()["appel"]["revision"] == 1
    assert Presence.objects.get(inscription_id=int(valide["KONE"])).statut == "absent"


@pytest.mark.parametrize("motif", ["", "  ", "ab", " a ", None, 12])
def test_un_motif_trop_court_est_refuse(client, pdp_fidele, s2602, valide, motif):
    r = corriger(client("f-a"), s2602, {valide["KONE"]: "retard"}, motif)
    assert r.status_code == 400 and r.json()["code"] == "motif"
    assert r.json()["appel"]["etat"] == "valide"
    assert not HistoriqueAppel.objects.exists()


def test_une_correction_sans_changement_est_refusee(client, pdp_fidele, s2602, valide):
    r = corriger(client("f-a"), s2602, {valide["KONE"]: "absent"})
    assert r.status_code == 400 and r.json()["code"] == "aucun_changement"
    assert corriger(client("f-a"), s2602, {}).json()["code"] == "aucun_changement"
    assert Appel.objects.get().revision == 1 and not HistoriqueAppel.objects.exists()


@pytest.mark.parametrize("valeur", [None, "", "malade", 3])
def test_un_statut_ne_se_vide_pas_et_doit_etre_connu(client, pdp_fidele, s2602, valide, valeur):
    r = corriger(client("f-a"), s2602, {valide["KONE"]: valeur})
    assert r.status_code == 400
    assert Presence.objects.get(inscription_id=int(valide["KONE"])).statut == "absent"


def test_un_inscrit_hors_de_l_appel_est_refuse(client, pdp_fidele, s2602, valide, referentiel):
    autre = ids(referentiel["S-2601"])["DUPONT"]
    r = corriger(client("f-a"), s2602, {autre: "present"})
    assert r.status_code == 400 and r.json()["code"] == "inscrit"
    nouveau = Inscription.objects.create(session=s2602, stagiaire=Inscription.objects.get(pk=int(autre)).stagiaire)
    assert corriger(client("f-a"), s2602, {str(nouveau.pk): "present"}).status_code == 400


@pytest.mark.parametrize("corps", [{"statuts": {}, "motif": "abc"}, {"revision": 1, "motif": "abc"},
                                   {"revision": 1, "statuts": [], "motif": "abc"}, {"revision": True, "statuts": {}}])
def test_une_correction_mal_formee_est_refusee(client, pdp_fidele, s2602, valide, corps):
    assert client("f-a").post(url(s2602, suffixe="/correction"), corps, format="json").status_code == 400


def test_une_correction_en_plusieurs_lignes_trace_chacune(client, pdp_fidele, s2602, valide):
    r = corriger(client("f-a"), s2602, {valide["KONE"]: "present", valide["ZOLA"]: "absent_excuse"})
    assert [(c["nom"], c["avant"], c["apres"]) for c in r.json()["historique"][0]["changements"]] == [
        ("KONE Zoé", "absent", "present"), ("ZOLA Max", "present", "absent_excuse")]


def test_les_corrections_se_suivent_la_plus_recente_d_abord(client, pdp_fidele, s2602, valide):
    corriger(client("f-a"), s2602, {valide["KONE"]: "retard"}, "premiere")
    r = corriger(client("f-a"), s2602, {valide["KONE"]: "present"}, "seconde", revision=2)
    assert r.json()["revision"] == 3
    assert [h["motif"] for h in r.json()["historique"]] == ["seconde", "premiere"]


def test_passer_a_present_retire_le_justificatif(client, pdp_fidele, s2602, valide):
    assert deposer(client("f-a"), s2602, valide["KONE"]).status_code == 200
    r = corriger(client("f-a"), s2602, {valide["KONE"]: "present"})
    assert r.status_code == 200
    kone = next(x for x in r.json()["inscrits"] if x["nom"] == "KONE")
    assert kone["justificatif"] is None
    assert r.json()["historique"][0]["changements"][0]["justificatifRetire"] is True
    assert lire_image(client("f-a"), s2602, valide["KONE"]).status_code == 404
    ligne = Presence.objects.get(inscription_id=int(valide["KONE"]))
    assert (ligne.justificatif, ligne.justificatif_par, ligne.justificatif_par_nom, ligne.justificatif_le) == ("", "", "", None)


def test_un_autre_statut_garde_le_justificatif(client, pdp_fidele, s2602, valide):
    deposer(client("f-a"), s2602, valide["KONE"])
    r = corriger(client("f-a"), s2602, {valide["KONE"]: "absent_excuse"})
    assert next(x for x in r.json()["inscrits"] if x["nom"] == "KONE")["justificatif"]["par"] == "Marie Fictive"
    assert "justificatifRetire" not in r.json()["historique"][0]["changements"][0]


def test_l_historique_ne_se_modifie_ni_ne_se_supprime(client, pdp_fidele, s2602, valide):
    corriger(client("f-a"), s2602, {valide["KONE"]: "retard"})
    h = HistoriqueAppel.objects.get()
    h.motif = "autre"
    with pytest.raises(HistoriqueEnAjoutSeul):
        h.save()
    with pytest.raises(HistoriqueEnAjoutSeul):
        h.delete()
    with pytest.raises(HistoriqueEnAjoutSeul):
        HistoriqueAppel.objects.update(motif="x")
    with pytest.raises(HistoriqueEnAjoutSeul):
        HistoriqueAppel.objects.all().delete()


# ── Justificatif ───────────────────────────────────────────────────────

def test_deposer_un_justificatif_puis_le_lire(client, pdp_fidele, s2602, valide):
    r = deposer(client("f-a"), s2602, valide["KONE"])
    assert r.status_code == 200
    a = r.json()
    kone = next(x for x in a["inscrits"] if x["nom"] == "KONE")
    assert kone["justificatif"]["par"] == "Marie Fictive" and kone["justificatif"]["le"]
    zola = next(x for x in a["inscrits"] if x["nom"] == "ZOLA")
    assert zola["justificatif"] is None
    image = lire_image(client("f-a"), s2602, valide["KONE"])
    assert image.status_code == 200 and image["Content-Type"] == "image/jpeg"
    assert image["Cache-Control"] == "private, no-cache"
    contenu = b"".join(image.streaming_content)
    assert contenu[:2] == b"\xff\xd8" and Image.open(io.BytesIO(contenu)).size == (40, 30)


def test_le_depot_ne_change_pas_la_revision_et_est_trace(client, pdp_fidele, s2602, valide):
    a = deposer(client("f-a"), s2602, valide["KONE"]).json()
    assert a["revision"] == 1 and Appel.objects.get().revision == 1
    h = a["historique"][0]
    assert (h["type"], h["motif"], h["auteur"]) == ("justificatif", "", "Marie Fictive")
    assert h["changements"] == [{"inscription": valide["KONE"], "nom": "KONE Zoé", "action": "depose"}]


def test_remplacer_puis_retirer_un_justificatif(client, pdp_fidele, s2602, valide):
    c = client("f-a")
    deposer(c, s2602, valide["KONE"])
    a = deposer(c, s2602, valide["KONE"], png((10, 200, 10))).json()
    assert a["historique"][0]["changements"][0]["action"] == "remplace"
    r = retirer(c, s2602, valide["KONE"])
    assert r.status_code == 200
    assert next(x for x in r.json()["inscrits"] if x["nom"] == "KONE")["justificatif"] is None
    assert [h["changements"][0]["action"] for h in r.json()["historique"]] == ["retire", "remplace", "depose"]
    assert r.json()["revision"] == 1
    assert lire_image(c, s2602, valide["KONE"]).status_code == 404


def test_retirer_sans_justificatif_est_introuvable(client, pdp_fidele, s2602, valide):
    assert retirer(client("f-a"), s2602, valide["KONE"]).status_code == 404
    assert not HistoriqueAppel.objects.exists()


def test_un_justificatif_ne_se_joint_qu_a_un_retard_ou_une_absence(client, pdp_fidele, s2602, valide):
    r = deposer(client("f-a"), s2602, valide["ZOLA"])  # present
    assert r.status_code == 409 and r.json()["code"] == "statut"
    assert r.json()["appel"]["etat"] == "valide"
    assert not HistoriqueAppel.objects.exists()


@pytest.mark.parametrize("statut", ["retard", "absent", "absent_excuse"])
def test_les_trois_statuts_justifiables(client, pdp_fidele, s2602, valide, statut):
    corriger(client("f-a"), s2602, {valide["ZOLA"]: statut})
    assert deposer(client("f-a"), s2602, valide["ZOLA"]).status_code == 200


def test_une_image_illisible_ou_un_corps_vide_est_refuse(client, pdp_fidele, s2602, valide):
    assert deposer(client("f-a"), s2602, valide["KONE"], b"pas une image").status_code == 400
    assert deposer(client("f-a"), s2602, valide["KONE"], b"").status_code == 400
    assert not HistoriqueAppel.objects.exists()
    assert Presence.objects.get(inscription_id=int(valide["KONE"])).justificatif == ""


def test_un_depot_est_possible_sur_un_appel_en_cours(client, pdp_fidele, s2602):
    i = ids(s2602)
    c = client("f-a")
    c.put(url(s2602), {"revision": 0, "statuts": {i["KONE"]: "retard"}}, format="json")
    r = deposer(c, s2602, i["KONE"])
    assert r.status_code == 200 and r.json()["etat"] == "en_cours" and r.json()["revision"] == 1
    # Une saisie faite avant le depot n'est pas heurtee : meme revision.
    assert c.put(url(s2602), {"revision": 1, "statuts": {i["ZOLA"]: "present"}}, format="json").status_code == 200


def test_un_depot_sans_statut_est_refuse(client, pdp_fidele, s2602, referentiel):
    i = ids(s2602)
    c = client("f-a")
    r = deposer(c, s2602, i["KONE"])  # pas d'appel du tout
    assert r.status_code == 409 and r.json()["code"] == "sans_statut"
    c.put(url(s2602), {"revision": 0, "statuts": {i["KONE"]: "absent"}}, format="json")
    r = deposer(c, s2602, i["ZOLA"])  # pas de ligne pour ZOLA
    assert r.status_code == 409 and r.json()["code"] == "sans_statut"
    assert deposer(c, s2602, ids(referentiel["S-2601"])["DUPONT"]).status_code == 404
    assert deposer(c, s2602, "abc").status_code == 404
    assert deposer(c, s2602, i["KONE"], jour="2026-03-14").status_code == 404
    assert retirer(c, s2602, "abc").status_code == 404


def test_lire_un_justificatif_inexistant_est_introuvable(client, pdp_fidele, s2602, valide):
    c = client("f-a")
    assert lire_image(c, s2602, valide["KONE"]).status_code == 404
    assert lire_image(c, s2602, "abc").status_code == 404
    assert lire_image(c, s2602, valide["KONE"], jour="2026-03-14").status_code == 404


def test_un_justificatif_dont_le_fichier_manque_est_introuvable(client, pdp_fidele, s2602, valide):
    import photos
    deposer(client("f-a"), s2602, valide["KONE"])
    for fichier in photos.PERMANENT.glob("*.jpg"):
        fichier.unlink()
    assert lire_image(client("f-a"), s2602, valide["KONE"]).status_code == 404


# ── Droits (PEP) ───────────────────────────────────────────────────────

def test_negatif_un_lecteur_ne_corrige_ni_ne_depose_mais_lit(client, pdp_fidele, s2602, valide):
    deposer(client("f-a"), s2602, valide["KONE"])
    avant = HistoriqueAppel.objects.count()
    c = client("lect")
    assert corriger(c, s2602, {valide["KONE"]: "retard"}).status_code == 403
    assert deposer(c, s2602, valide["KONE"]).status_code == 403
    assert retirer(c, s2602, valide["KONE"]).status_code == 403
    assert lire_image(c, s2602, valide["KONE"]).status_code == 200
    a = c.get(url(s2602)).json()
    assert a["peutFaire"] is False and a["inscrits"][0]["justificatif"]["par"] == "Marie Fictive"
    assert HistoriqueAppel.objects.count() == avant
    assert Presence.objects.get(inscription_id=int(valide["KONE"])).statut == "absent"


def test_negatif_un_formateur_d_une_autre_session_n_a_aucun_acces(client, pdp_fidele, s2602, valide):
    deposer(client("f-a"), s2602, valide["KONE"])
    c = client("f-b")
    assert corriger(c, s2602, {valide["KONE"]: "retard"}).status_code == 403
    assert deposer(c, s2602, valide["KONE"]).status_code == 403
    assert retirer(c, s2602, valide["KONE"]).status_code == 403
    assert lire_image(c, s2602, valide["KONE"]).status_code == 403
    assert Presence.objects.get(inscription_id=int(valide["KONE"])).justificatif


def test_negatif_le_superadmin_lit_sans_ecrire(client, pdp_fidele, s2602, valide):
    deposer(client("f-a"), s2602, valide["KONE"])
    c = client("tech")
    assert corriger(c, s2602, {valide["KONE"]: "retard"}).status_code == 403
    assert deposer(c, s2602, valide["KONE"]).status_code == 403
    assert retirer(c, s2602, valide["KONE"]).status_code == 403
    assert lire_image(c, s2602, valide["KONE"]).status_code == 200


def test_l_administrateur_du_referentiel_corrige_et_depose(client, pdp_fidele, s2602, valide):
    assert corriger(client("adm"), s2602, {valide["KONE"]: "retard"}).json()["historique"][0]["auteur"] == "Admin DEV1"
    assert deposer(client("adm"), s2602, valide["KONE"]).status_code == 200


def test_chaque_route_demande_le_pdp_avec_les_formateurs(client, pdp_fidele, s2602, valide):
    pdp_fidele.demandes.clear()
    c = client("f-a")
    corriger(c, s2602, {valide["KONE"]: "retard"})
    deposer(c, s2602, valide["KONE"])
    lire_image(c, s2602, valide["KONE"])
    retirer(c, s2602, valide["KONE"])
    vues = [(d["action"], d["attr"]["formateurs"]) for d in pdp_fidele.demandes if d["kind"] == "session_formation"]
    assert vues == [("faire_appel", ["f-a"])] * 2 + [("lire_appel", ["f-a"])] + [("faire_appel", ["f-a"])]


def test_negatif_un_anonyme_est_refuse(anonyme, s2602):
    assert anonyme.post(url(s2602, suffixe="/correction"), {}, format="json").status_code in (401, 403)
    assert anonyme.get(url(s2602, suffixe="/justificatifs/1.jpg")).status_code in (401, 403)
    assert anonyme.delete(url(s2602, suffixe="/justificatifs/1")).status_code in (401, 403)


# ── Revue L4 (docs/revues/l4-justificatif.md) ──────────────────────────

def fichiers():
    return sorted(f.stem for f in photos.PERMANENT.glob("*.jpg"))


def test_enregistrer_present_retire_le_justificatif_d_un_appel_en_cours(
        client, pdp_fidele, s2602, django_capture_on_commit_callbacks):
    i = ids(s2602)
    c = client("f-a")
    c.put(url(s2602), {"revision": 0, "statuts": {i["KONE"]: "absent"}}, format="json")
    with django_capture_on_commit_callbacks(execute=True):
        deposer(c, s2602, i["KONE"])
    assert len(fichiers()) == 1
    with django_capture_on_commit_callbacks(execute=True):
        r = c.put(url(s2602), {"revision": 1, "statuts": {i["KONE"]: "present"}}, format="json")
    assert r.status_code == 200
    kone = next(x for x in r.json()["inscrits"] if x["id"] == i["KONE"])
    assert kone["justificatif"] is None
    h = r.json()["historique"][0]
    assert h["type"] == "justificatif"
    assert h["changements"] == [{"inscription": i["KONE"], "nom": "KONE Zoé", "action": "retire", "statut": "present"}]
    assert fichiers() == []
    assert lire_image(c, s2602, i["KONE"]).status_code == 404


def test_enregistrer_un_autre_motif_d_absence_garde_le_justificatif(client, pdp_fidele, s2602):
    i = ids(s2602)
    c = client("f-a")
    c.put(url(s2602), {"revision": 0, "statuts": {i["KONE"]: "absent"}}, format="json")
    deposer(c, s2602, i["KONE"])
    r = c.put(url(s2602), {"revision": 1, "statuts": {i["KONE"]: "retard"}}, format="json")
    assert next(x for x in r.json()["inscrits"] if x["id"] == i["KONE"])["justificatif"] is not None


def test_un_absent_de_la_session_recoit_un_justificatif_avant_la_validation(client, pdp_fidele, s2602):
    i = ids(s2602)
    Inscription.objects.filter(pk=int(i["KONE"])).update(absent=True)
    c = client("f-a")
    r = deposer(c, s2602, i["KONE"])  # aucun appel encore
    assert r.status_code == 200
    a = r.json()
    assert (a["etat"], a["revision"]) == ("en_cours", 0)
    kone = next(x for x in a["inscrits"] if x["id"] == i["KONE"])
    assert kone["statut"] == "absent" and kone["justificatif"] is not None
    # La validation ne double pas sa ligne et garde le justificatif.
    c.put(url(s2602), {"revision": 0, "statuts": {i["ZOLA"]: "present"}}, format="json")
    r = c.post(url(s2602, suffixe="/validation"), {"revision": 1}, format="json")
    assert r.status_code == 200
    assert Presence.objects.filter(inscription_id=int(i["KONE"])).count() == 1
    assert next(x for x in r.json()["inscrits"] if x["id"] == i["KONE"])["justificatif"] is not None


def test_retirer_efface_l_image_sauf_si_une_photo_de_compte_rendu_la_partage(
        client, pdp_fidele, s2602, valide, django_capture_on_commit_callbacks):
    c = client("f-a")
    with django_capture_on_commit_callbacks(execute=True):
        deposer(c, s2602, valide["KONE"])
    ident = Presence.objects.get(inscription_id=int(valide["KONE"])).justificatif
    Photo.objects.create(owner="f-a", ident=ident)
    with django_capture_on_commit_callbacks(execute=True):
        assert retirer(c, s2602, valide["KONE"]).status_code == 200
    assert fichiers() == [ident]
    Photo.objects.all().delete()
    with django_capture_on_commit_callbacks(execute=True):
        deposer(c, s2602, valide["KONE"])
        assert retirer(c, s2602, valide["KONE"]).status_code == 200
    assert fichiers() == []


def test_remplacer_efface_l_ancienne_image(client, pdp_fidele, s2602, valide, django_capture_on_commit_callbacks):
    c = client("f-a")
    with django_capture_on_commit_callbacks(execute=True):
        deposer(c, s2602, valide["KONE"], png((10, 10, 10)))
        deposer(c, s2602, valide["KONE"], png((250, 250, 250)))
    assert fichiers() == [Presence.objects.get(inscription_id=int(valide["KONE"])).justificatif]


def test_un_depot_refuse_ne_laisse_pas_d_image(client, pdp_fidele, s2602, valide, django_capture_on_commit_callbacks):
    with django_capture_on_commit_callbacks(execute=True):
        r = deposer(client("f-a"), s2602, valide["ZOLA"])  # present
    assert r.status_code == 409 and r.json()["code"] == "statut"
    assert fichiers() == []


def test_corriger_en_present_efface_l_image(client, pdp_fidele, s2602, valide, django_capture_on_commit_callbacks):
    c = client("f-a")
    with django_capture_on_commit_callbacks(execute=True):
        deposer(c, s2602, valide["KONE"])
        assert corriger(c, s2602, {valide["KONE"]: "present"}).status_code == 200
    assert fichiers() == []


def test_un_motif_trop_long_est_refuse(client, pdp_fidele, s2602, valide):
    r = corriger(client("f-a"), s2602, {valide["KONE"]: "retard"}, "x" * 501)
    assert r.status_code == 400 and r.json()["code"] == "motif"
    assert corriger(client("f-a"), s2602, {valide["KONE"]: "retard"}, "x" * 500).status_code == 200


def test_l_historique_survit_a_la_suppression_de_l_appel(client, pdp_fidele, s2602, valide):
    corriger(client("f-a"), s2602, {valide["KONE"]: "retard"})
    Appel.objects.all().delete()
    h = HistoriqueAppel.objects.get()
    assert h.appel_id is None and h.session_ref == str(s2602.pk) and h.jour.isoformat() == JOUR


# ── Contre-revue passe 2 (J4b, J6b, N1–N3, N6) ─────────────────────────

def _fichier(ident):
    return photos._chemin(ident)


def test_les_refus_du_justificatif_portent_un_code(client, pdp_fidele, s2602, valide):
    c = client("f-a")
    r = retirer(c, s2602, valide["KONE"])
    assert r.status_code == 404 and r.json()["code"] == "introuvable" and r.json()["appel"]["etat"] == "valide"
    assert deposer(c, s2602, "999999").json()["code"] == "introuvable"
    assert deposer(c, s2602, valide["KONE"], b"pas une image").json()["code"] == "image"
    assert deposer(c, s2602, valide["KONE"], b"").json()["code"] == "image"


def test_supprimer_la_session_efface_l_image_du_justificatif(client, pdp_fidele, s2602, valide, django_capture_on_commit_callbacks):
    deposer(client("f-a"), s2602, valide["KONE"])
    ident = Presence.objects.exclude(justificatif="").get().justificatif
    assert _fichier(ident)
    with django_capture_on_commit_callbacks(execute=True):
        Appel.objects.filter(session=s2602).delete()
    assert not Presence.objects.exists() and not _fichier(ident)


def test_un_effacement_concurrent_est_rattrape_apres_le_depot(client, pdp_fidele, s2602, valide, monkeypatch):
    from comptes_rendus import appel
    joindre = appel.AppelJustificatif._joindre

    def puis_effacer(self, *args):
        r = joindre(self, *args)
        _fichier(args[-1]).unlink()  # un `_liberer` concurrent est passe avant notre validation
        return r
    monkeypatch.setattr(appel.AppelJustificatif, "_joindre", puis_effacer)
    assert deposer(client("f-a"), s2602, valide["KONE"]).status_code == 200
    assert _fichier(Presence.objects.exclude(justificatif="").get().justificatif)


def test_un_echec_d_effacement_ne_fait_pas_echouer_le_retrait(client, pdp_fidele, s2602, valide, monkeypatch):
    c = client("f-a")
    deposer(c, s2602, valide["KONE"])
    import pathlib

    def refuse(self, missing_ok=False):
        raise PermissionError("verrouille")
    monkeypatch.setattr(pathlib.Path, "unlink", refuse)
    assert retirer(c, s2602, valide["KONE"]).status_code == 200
    assert not Presence.objects.exclude(justificatif="").exists()


def test_une_exception_imprevue_ne_laisse_pas_d_image_orpheline(client, pdp_fidele, s2602, valide, monkeypatch):
    from comptes_rendus import appel

    def casse(*args, **kwargs):
        raise RuntimeError("imprevu")
    monkeypatch.setattr(appel.AppelJustificatif, "_tracer", casse)
    avant = set(photos.PERMANENT.glob("*.jpg"))
    c = client("f-a")
    c.raise_request_exception = False
    assert deposer(c, s2602, valide["KONE"]).status_code == 500
    assert set(photos.PERMANENT.glob("*.jpg")) == avant
    assert not Presence.objects.exclude(justificatif="").exists()


def test_une_ligne_vide_d_un_absent_de_session_se_justifie_et_le_garde(client, pdp_fidele, s2602):
    i = ids(s2602)
    Inscription.objects.filter(pk=i["KONE"]).update(absent=True)
    c = client("f-a")
    c.put(url(s2602), {"revision": 0, "statuts": {i["ZOLA"]: "present"}}, format="json")
    appel_ = Appel.objects.get()
    Presence.objects.create(appel=appel_, inscription_id=int(i["KONE"]), statut="")
    assert deposer(c, s2602, i["KONE"]).status_code == 200
    Presence.objects.filter(inscription_id=int(i["KONE"])).update(statut="absent")
    r = c.put(url(s2602), {"revision": appel_.revision, "statuts": {i["KONE"]: ""}}, format="json")
    assert r.status_code == 200, r.json()
    assert Presence.objects.get(inscription_id=int(i["KONE"])).statut == ""
    assert Presence.objects.get(inscription_id=int(i["KONE"])).justificatif


def test_un_justificatif_pour_un_stagiaire_retire_entre_temps_est_introuvable(
        client, pdp_fidele, s2602, valide, monkeypatch):
    monkeypatch.setattr(appel_module, "_inscrits_vivants", lambda session: {})
    r = deposer(client("f-a"), s2602, valide["KONE"])
    assert r.status_code == 404 and r.json()["code"] == "introuvable"
    assert not Photo.objects.exists()
