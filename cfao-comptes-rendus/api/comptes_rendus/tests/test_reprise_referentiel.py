"""Reprise des anciens comptes rendus dans le referentiel (D10)."""
import json

import pytest
from django.core.management import call_command

from comptes_rendus import reprise
from comptes_rendus.models import Brouillon, Inscription


def ancien(ident, owner="f-a", **extra):
    contenu = {"codeFormation": "abc-101", "intitule": "Ancien", "debut": "2026-02-02", "fin": "2026-02-04",
               "participants": [], "revision": 3, "termineLe": "2026-02-05T10:00:00.000Z",
               "textes": {"bilan": "Texte du formateur"}, "sessionId": "s-demo-1"}
    contenu.update(extra)
    return Brouillon.objects.create(owner=owner, ident=ident, contenu=contenu, modifie_le="2026-02-05T10:00:00.000Z")


def decisions():
    return {l["ident"]: (l["decision"], l["numero"], l["motif"]) for l in reprise.examiner()}


def test_l_essai_trouve_la_session_de_meme_code_et_memes_dates_sans_rien_ecrire(referentiel):
    b = ancien("old1")
    assert decisions()["old1"] == (reprise.RATTACHE, "S-2601", "")
    b.refresh_from_db()
    assert b.session_id is None and b.contenu["revision"] == 3


def test_appliquer_rattache_en_gardant_auteur_statut_et_contenu(referentiel):
    b = ancien("old1")
    reprise.appliquer(reprise.examiner())
    b.refresh_from_db()
    s = referentiel["S-2601"]
    assert b.session_id == s.pk and b.contenu["sessionId"] == str(s.pk)
    assert b.contenu["numeroSession"] == "S-2601"
    assert b.owner == "f-a"
    assert b.contenu["termineLe"] == "2026-02-05T10:00:00.000Z"
    assert b.contenu["textes"] == {"bilan": "Texte du formateur"}
    assert b.contenu["codeFormation"] == "abc-101"
    assert b.contenu["revision"] == 4 and b.modifie_le == "2026-02-05T10:00:00.000Z"

def test_rattache_par_la_reprise_il_perd_ses_marques_de_saisie_libre(referentiel):
    b = ancien("old1", manuel=True)
    reprise.appliquer(reprise.examiner())
    b.refresh_from_db()
    assert b.session_id == referentiel["S-2601"].pk
    assert "manuel" not in b.contenu


@pytest.mark.parametrize("extra, motif", [
    ({"debut": "2026-02-03"}, "aucune session de même code et mêmes dates"),
    ({"codeFormation": ""}, "code de formation ou dates manquants"),
    ({"participants": [{"nom": "INCONNU", "prenom": "Zed"}]}, "stagiaire non inscrit à la session S-2601"),
])
def test_sans_session_sure_le_brouillon_est_hors_referentiel(referentiel, extra, motif):
    b = ancien("old1", **extra)
    assert decisions()["old1"] == (reprise.HORS, "", motif)
    reprise.appliquer(reprise.examiner())
    b.refresh_from_db()
    assert b.session_id is None
    assert b.contenu["horsReferentiel"] is True and b.contenu["horsReferentielMotif"] == motif
    assert b.contenu["sessionId"] == "s-demo-1"


def test_les_stagiaires_reconnus_par_leur_nom_permettent_le_rattachement(referentiel):
    i = Inscription.objects.filter(session=referentiel["S-2601"]).select_related("stagiaire").first()
    ancien("old1", participants=[{"nom": i.stagiaire.nom, "prenom": i.stagiaire.prenom, "entreeBrut": "12"}])
    assert decisions()["old1"][0] == reprise.RATTACHE


def test_deux_anciens_pour_une_meme_session_ne_sont_pas_departages(referentiel):
    referentiel["S-2601"].animations.exclude(formateur_id="f-a").update(formateur_id="f-b")
    ancien("old1", owner="f-a")
    ancien("old2", owner="f-b")
    d = decisions()
    assert d["old1"] == d["old2"] == (reprise.HORS, "", "2 comptes rendus pour la session S-2601")


def test_un_auteur_qui_n_anime_pas_la_session_garde_son_compte_rendu(referentiel):
    # f-b n'anime pas S-2601 : rattache, il ne pourrait plus le lire.
    b = ancien("old1", owner="f-b")
    assert decisions()["old1"] == (reprise.HORS, "", "l'auteur n'anime pas la session S-2601")
    reprise.appliquer(reprise.examiner())
    b.refresh_from_db()
    assert b.session_id is None and b.owner == "f-b"


def test_la_copie_de_l_equipe_technique_ne_bloque_pas_l_original(referentiel):
    b = ancien("old1", owner="f-a")
    ancien("old1", owner="sa-1")
    d = {(l["owner"], l["decision"]) for l in reprise.examiner()}
    assert d == {("f-a", reprise.RATTACHE), ("sa-1", reprise.HORS)}
    reprise.appliquer(reprise.examiner())
    b.refresh_from_db()
    assert b.session_id == referentiel["S-2601"].pk


def test_une_session_pourvue_entre_l_examen_et_l_application_n_est_pas_ecrasee(referentiel):
    b = ancien("old1")
    rapport = reprise.examiner()
    s = referentiel["S-2601"]
    Brouillon.objects.create(owner="f-a", ident="neuf", contenu={"sessionId": str(s.pk)},
                             modifie_le="2026-03-01", session=s)
    assert reprise.appliquer(rapport) == []
    b.refresh_from_db()
    assert b.session_id is None


def test_l_annulation_rend_le_numero_et_l_ecrivain_d_avant(referentiel):
    b = ancien("old1", numeroSession="ANCIEN-1", ecrivain="poste-1")
    fait = reprise.appliquer(reprise.examiner())
    assert reprise.annuler(fait) == 1
    b.refresh_from_db()
    assert b.contenu["numeroSession"] == "ANCIEN-1" and b.contenu["ecrivain"] == "poste-1"


def test_apres_une_ecriture_tierce_l_annulation_garde_l_ecrivain_de_la_reprise(referentiel):
    b = ancien("old1", ecrivain="poste-1")
    fait = reprise.appliquer(reprise.examiner())
    b.refresh_from_db()
    b.contenu["ecrivain"] = "poste-2"
    b.save(update_fields=["contenu"])
    assert reprise.annuler(fait) == 1
    b.refresh_from_db()
    assert b.contenu["ecrivain"] == reprise.ECRIVAIN


def test_un_auteur_qui_n_anime_plus_la_session_a_l_application_n_est_pas_rattache(referentiel):
    b = ancien("old1")
    rapport = reprise.examiner()
    referentiel["S-2601"].animations.filter(formateur_id="f-a").delete()
    assert reprise.appliquer(rapport) == []
    b.refresh_from_db()
    assert b.session_id is None


def test_une_session_deja_pourvue_ne_recoit_pas_d_ancien(referentiel):
    s = referentiel["S-2601"]
    Brouillon.objects.create(owner="f-b", ident="neuf", contenu={"sessionId": str(s.pk)},
                             modifie_le="2026-03-01", session=s)
    ancien("old1")
    assert decisions()["old1"] == (reprise.HORS, "", "la session S-2601 a déjà son compte rendu")


def test_hors_catalogue_et_deja_lies_ne_sont_pas_examines(referentiel):
    ancien("cat", horsCatalogue=True)
    s = referentiel["S-2603"]
    Brouillon.objects.create(owner="f-b", ident="lie", contenu={"sessionId": str(s.pk)}, modifie_le="x")
    assert set(decisions()) == set()


def test_une_seconde_application_ne_refait_rien(referentiel):
    ancien("old1")
    ancien("old2", debut="2020-01-01")
    assert len(reprise.appliquer(reprise.examiner())) == 2
    assert reprise.examiner() == []


def test_la_commande_enregistre_le_rapport_et_l_annulation_remet_l_etat(referentiel, tmp_path):
    b = ancien("old1")
    h = ancien("old2", debut="2020-01-01")
    essai = tmp_path / "essai.json"
    call_command("reprendre_comptes_rendus", rapport=str(essai))
    assert json.loads(essai.read_text(encoding="utf-8"))["applique"] is False
    b.refresh_from_db()
    assert b.session_id is None

    fait = tmp_path / "fait.json"
    call_command("reprendre_comptes_rendus", appliquer=True, rapport=str(fait))
    b.refresh_from_db()
    assert b.session_id == referentiel["S-2601"].pk

    call_command("reprendre_comptes_rendus", annuler=str(fait))
    b.refresh_from_db()
    h.refresh_from_db()
    assert b.session_id is None and b.contenu["sessionId"] == "s-demo-1"
    assert "numeroSession" not in b.contenu
    assert "horsReferentiel" not in h.contenu


def test_la_copie_perimee_d_un_poste_cede_la_place_a_la_version_rattachee(client, pdp_fidele, referentiel):
    ancien("old1")
    reprise.appliquer(reprise.examiner())
    copie = {"codeFormation": "abc-101", "debut": "2026-02-02", "fin": "2026-02-04", "participants": [],
             "revision": 3, "sessionId": "s-demo-1"}
    r = client("f-a").put("/cr-donnees/brouillons/old1", copie, format="json")
    assert r.status_code == 409
    assert r.json()["brouillon"]["sessionId"] == str(referentiel["S-2601"].pk)


def test_un_compte_rendu_lie_avant_d11_recoit_son_numero_a_la_lecture(client, pdp_fidele, referentiel):
    s = referentiel["S-2601"]
    Brouillon.objects.create(owner="f-a", ident="lie", contenu={"sessionId": str(s.pk), "revision": 1},
                             modifie_le="2026-03-01", session=s)
    r = client("f-a").get("/cr-donnees/brouillons/lie")
    assert r.status_code == 200 and r.json()["numeroSession"] == "S-2601"
    assert "numeroSession" not in Brouillon.objects.get(ident="lie").contenu
