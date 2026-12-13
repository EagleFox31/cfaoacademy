"""Historique du compte rendu partage, formateurs externes, hors catalogue (lot L2.4)."""
import io

import pytest

from comptes_rendus import historique, import_referentiel
from comptes_rendus.models import Animation, Brouillon, HistoriqueCompteRendu, HistoriqueEnAjoutSeul

from conftest import construire_excel
from test_compte_rendu_partage_api import corps, cree, passer_le_verrou, s, url  # noqa: F401  (fixtures)


def h_url(ident="cr1"):
    return f"/cr-donnees/brouillons/{ident}/historique"


# ── Diff ───────────────────────────────────────────────────────────────

def test_seules_les_rubriques_changees_sont_notees():
    avant = {"revision": 3, "modifieLe": "a", "textes": {"x": "1", "y": "2"}, "objectifs": ["o"]}
    apres = {"revision": 4, "modifieLe": "b", "textes": {"x": "1", "y": "3"}, "objectifs": ["o"]}
    assert historique.changements(avant, apres) == [{"rubrique": "textes.y", "avant": "2", "apres": "3"}]


def test_texte_long_tronque_et_photo_par_identifiant():
    long = "a" * 5000
    ch = historique.changements({}, {"textes": {"t": long}, "photoGroupe": {"id": "p1", "url": "/x.jpg"}})
    par = {c["rubrique"]: c for c in ch}
    assert len(par["textes.t"]["apres"]) == historique.LONGUEUR_MAX + 1
    assert par["photoGroupe"]["apres"] == "p1" and par["photoGroupe"]["avant"] is None


def test_un_objet_vide_qui_se_remplit_ne_donne_que_la_rubrique_remplie():
    ch = historique.changements({"textes": {}}, {"textes": {"conclusion": "Fin"}})
    assert ch == [{"rubrique": "textes.conclusion", "avant": None, "apres": "Fin"}]


# ── API ────────────────────────────────────────────────────────────────

def test_chaque_enregistrement_accepte_ajoute_une_ligne(client, s, cree):
    assert client("f-a").put(url("cr1"), corps(s, revision=cree["revision"],
                                              textes={"objectifs.objectifs": "Revu"}), format="json").status_code == 200
    passer_le_verrou(client)
    client("f-b").put(url("cr1"), corps(s, revision=cree["revision"] + 1,
                                        textes={"objectifs.objectifs": "Complete"}), format="json")
    lignes = client("f-b").get(h_url()).json()["historique"]
    assert [(l["auteurNom"], l["revision"]) for l in lignes] == [
        ("Paul Autre", cree["revision"] + 2), ("Marie Fictive", cree["revision"] + 1), ("Marie Fictive", cree["revision"])]
    assert lignes[0]["changements"] == [{"rubrique": "textes.objectifs.objectifs", "avant": "Revu", "apres": "Complete"}]
    assert "textes.objectifs.objectifs" in lignes[-1]["rubriques"]  # creation


def test_un_envoi_sans_changement_n_ajoute_rien(client, s, cree):
    client("f-a").put(url("cr1"), corps(s, revision=cree["revision"], modifieLe="2026-11-16T10:00:00Z"), format="json")
    assert HistoriqueCompteRendu.objects.count() == 1


def test_une_ecriture_refusee_n_ajoute_rien(client, s, cree):
    client("f-b").put(url("cr1"), corps(s, revision=cree["revision"], textes={"x": "y"}), format="json")  # 423
    passer_le_verrou(client)
    client("f-b").put(url("cr1"), corps(s, revision=0, textes={"x": "y"}), format="json")  # 409
    assert HistoriqueCompteRendu.objects.count() == 1


def test_le_lecteur_lit_l_historique(client, cree):
    assert len(client("lect").get(h_url()).json()["historique"]) == 1


def test_negatif_un_formateur_d_une_autre_session_ne_lit_pas_l_historique(client, cree):
    assert client("f-c").get(h_url()).status_code == 403


@pytest.mark.parametrize("methode", ["put", "patch", "delete", "post"])
def test_negatif_l_historique_ne_se_modifie_pas_par_l_api(client, cree, methode):
    assert getattr(client("tech"), methode)(h_url(), {}, format="json").status_code == 405
    assert HistoriqueCompteRendu.objects.count() == 1


def test_negatif_l_historique_ne_se_modifie_pas_par_le_modele(cree):
    h = HistoriqueCompteRendu.objects.get()
    h.auteur = "autre"
    with pytest.raises(HistoriqueEnAjoutSeul):
        h.save()
    with pytest.raises(HistoriqueEnAjoutSeul):
        h.delete()


def test_un_brouillon_a_un_seul_auteur_n_a_pas_d_historique(client, pdp_fidele):
    client("f-a").put(url("solo"), {"textes": {"a": "b"}}, format="json")
    assert client("f-a").get(h_url("solo")).status_code == 404
    assert not HistoriqueCompteRendu.objects.exists()


# ── Externe a l'import ─────────────────────────────────────────────────

def test_externe_sans_compte_du_centre(referentiel):
    a = {x.nom_fichier: x.externe for x in Animation.objects.filter(session=referentiel["S-2601"])}
    assert a == {"Marie FICTIVE": False, "Jean INCONNU": True}


def test_un_compte_marque_externe_rend_l_animation_externe(settings, db, profils_referentiel):
    import json
    from pathlib import Path
    profils = [dict(p, categorie="externe") if p["id"] == "f-b" else p for p in profils_referentiel]
    Path(settings.PROFILS_LOCAUX).write_text(json.dumps(profils), encoding="utf-8")
    import_referentiel.appliquer(import_referentiel.lire(io.BytesIO(construire_excel())), auteur="t")
    assert Animation.objects.get(nom_fichier="Paul AUTRE").externe is True
    assert Animation.objects.get(nom_fichier="Marie FICTIVE", session__numero="S-2601").externe is False


def test_la_carte_de_session_montre_externe(client, pdp_fidele, s):
    rep = client("f-a").get(f"/cr-donnees/sessions/{s.pk}")
    assert rep.status_code == 200
    assert {f["nom"]: f["externe"] for f in rep.json()["formateurs"]}["Jean INCONNU"] is True


# ── Hors catalogue ─────────────────────────────────────────────────────

def test_negatif_hors_catalogue_n_est_plus_cree(client, pdp_fidele, referentiel):
    # 11/12 : un compte rendu part toujours d'une session.
    corps_libre = {"sessionId": "manuel-1700000000", "horsCatalogue": True, "textes": {"a": "b"}}
    r = client("f-a").put(url("hc"), corps_libre, format="json")
    assert r.status_code == 400 and "hors session" in r.json()["erreur"]
    assert not Brouillon.objects.filter(ident="hc").exists()


def test_negatif_sans_le_drapeau_le_referentiel_reste_impose(client, pdp_fidele, referentiel):
    r = client("f-a").put(url("hc"), {"sessionId": "manuel-1700000000", "horsCatalogue": "oui"}, format="json")
    assert r.status_code == 400


def test_le_drapeau_hors_catalogue_ne_reste_pas_sur_une_session(client, s, pdp_fidele):
    r = client("f-a").put(url("hc"), corps(s, horsCatalogue=True, manuel=True), format="json")
    assert r.status_code == 200
    contenu = Brouillon.objects.get(ident="hc").contenu
    assert "horsCatalogue" not in contenu and "manuel" not in contenu
