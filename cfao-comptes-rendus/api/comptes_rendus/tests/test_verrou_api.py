"""Verrou du compte rendu partage (lot L2.3) : un seul formateur modifie a la fois."""
from datetime import timedelta

import pytest

from comptes_rendus.models import Brouillon, HistoriqueCompteRendu, Verrou

from test_compte_rendu_partage_api import corps, cree, s, url  # noqa: F401  (fixtures)


def v_url(ident="cr1"):
    return f"/cr-donnees/brouillons/{ident}/verrou"


def vieillir(secondes, *champs):
    """Recule l'horloge du verrou, comme un poste resté muet (veille, coupure, inaction)."""
    v = Verrou.objects.get()
    for champ in champs or ("signe_de_vie", "derniere_saisie"):
        setattr(v, champ, getattr(v, champ) - timedelta(seconds=secondes))
    v.save()


def ecrire(client, qui, session, revision, texte):
    return client(qui).put(url("cr1"), corps(session, revision=revision,
                                             textes={"objectifs.objectifs": texte}), format="json")


def test_le_createur_detient_le_verrou_et_les_autres_le_voient(client, cree):
    assert client("f-a").get(v_url()).json()["detenu"] is True
    rep = client("f-b").get(v_url()).json()
    assert rep["libre"] is False and rep["detenu"] is False
    assert rep["detenteurNom"] == "Marie Fictive" and rep["prisLe"]


def test_ecrire_sans_le_verrou_est_refuse(client, s, cree):
    r = ecrire(client, "f-b", s, cree["revision"], "Le mien")
    assert r.status_code == 423
    assert r.json()["verrou"]["detenteurNom"] == "Marie Fictive"
    assert Brouillon.objects.get(ident="cr1").contenu["textes"] == {"objectifs.objectifs": "Objectifs"}
    assert client("f-b").post(v_url()).status_code == 423
    assert client("f-b").delete(url("cr1")).status_code == 423


def test_le_verrou_rendu_passe_au_collegue(client, s, cree):
    assert client("f-a").delete(v_url()).json()["libre"] is True
    assert client("f-b").post(v_url()).json()["detenu"] is True
    assert ecrit_ok(ecrire(client, "f-b", s, cree["revision"], "Complete"))
    assert ecrire(client, "f-a", s, cree["revision"] + 1, "Retour").status_code == 423


def ecrit_ok(r):
    return r.status_code == 200 and r.json()["ecrit"] is True


def test_signe_de_vie_du_detenteur_seul(client, cree):
    assert client("f-a").patch(v_url(), {"saisie": True}, format="json").status_code == 200
    assert client("f-b").patch(v_url(), {}, format="json").status_code == 423


def test_poste_muet_2_minutes_le_verrou_se_libere(client, s, cree):
    vieillir(121, "signe_de_vie")
    assert client("f-b").get(v_url()).json()["libre"] is True
    assert client("f-a").patch(v_url(), {}, format="json").status_code == 423
    assert ecrire(client, "f-a", s, cree["revision"], "Sans verrou").status_code == 423


def test_15_minutes_sans_saisie_le_signe_de_vie_ne_suffit_plus(client, cree):
    vieillir(60, "signe_de_vie")
    vieillir(901, "derniere_saisie")
    assert client("f-a").patch(v_url(), {}, format="json").status_code == 423
    # « Reprendre l'edition » : libre, il le reprend.
    assert client("f-a").post(v_url()).json()["detenu"] is True


def test_poste_en_veille_qui_revient_apres_qu_un_collegue_a_ecrit(client, s, cree):
    vieillir(180)
    assert client("f-b").post(v_url()).status_code == 200
    assert ecrit_ok(ecrire(client, "f-b", s, cree["revision"], "Ecrit par Paul"))
    client("f-b").delete(v_url())
    # Retour de f-a : verrou perdu, il le reprend, mais sa copie est perimee.
    assert client("f-a").patch(v_url(), {"saisie": True}, format="json").status_code == 423
    assert client("f-a").post(v_url()).json()["revision"] == cree["revision"] + 1
    r = ecrire(client, "f-a", s, cree["revision"], "Saisi hors ligne")
    assert r.status_code == 409
    assert r.json()["brouillon"]["textes"] == {"objectifs.objectifs": "Ecrit par Paul"}
    assert Brouillon.objects.get(ident="cr1").contenu["textes"] == {"objectifs.objectifs": "Ecrit par Paul"}


def test_poste_en_veille_qui_revient_alors_que_le_collegue_tient_le_verrou(client, s, cree):
    vieillir(180)
    client("f-b").post(v_url())
    assert client("f-a").post(v_url()).status_code == 423
    assert ecrire(client, "f-a", s, cree["revision"], "Saisi hors ligne").status_code == 423


def test_poste_en_veille_qui_revient_sans_changement_reprend_et_envoie(client, s, cree):
    vieillir(180)
    assert client("f-a").post(v_url()).status_code == 200
    assert ecrit_ok(ecrire(client, "f-a", s, cree["revision"], "Saisi hors ligne"))


def test_deux_prises_sur_un_verrou_libre_un_seul_gagne(client, cree):
    vieillir(180)
    codes = sorted([client("f-b").post(v_url()).status_code, client("f-a").post(v_url()).status_code])
    assert codes == [200, 423]
    assert Verrou.objects.count() == 1


def test_l_administrateur_libere_a_la_main_et_c_est_trace(client, cree):
    assert client("adm").delete(v_url()).json()["libre"] is True
    h = HistoriqueCompteRendu.objects.get(auteur="adm")
    assert (h.auteur, h.ident, h.revision) == ("adm", "cr1", cree["revision"])
    assert h.changements == [{"rubrique": "verrou", "avant": "Marie Fictive", "apres": "libere a la main"}]
    assert client("f-b").post(v_url()).status_code == 200


@pytest.mark.parametrize("qui", ["f-b", "lect", "f-c"])
def test_negatif_ni_collegue_ni_lecteur_ni_tiers_ne_liberent(client, cree, qui):
    assert client(qui).delete(v_url()).status_code == 403
    assert Verrou.objects.get().detenteur == "f-a"


@pytest.mark.parametrize("qui", ["lect", "f-c"])
def test_negatif_ni_lecteur_ni_tiers_ne_prennent_le_verrou(client, cree, qui):
    client("f-a").delete(v_url())
    assert client(qui).post(v_url()).status_code == 403
    assert not Verrou.objects.exists()


def test_un_brouillon_hors_session_n_a_pas_de_verrou(client, pdp_fidele):
    # Ancien compte rendu hors session : un seul auteur, consultation seule (11/12).
    Brouillon.objects.create(owner="f-a", ident="solo", contenu={"textes": {}}, modifie_le="2026-01-01T00:00:00.000Z")
    assert client("f-a").get(v_url("solo")).status_code == 404
    assert not Verrou.objects.exists()
