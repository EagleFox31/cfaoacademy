"""Compte rendu partage (lot L2.2) : un seul par session, ecrit a egalite par ses formateurs."""
from unittest import mock

import pytest
from django.db import IntegrityError

from comptes_rendus import stockage
from comptes_rendus.models import Animation, Brouillon, Suppression


def url(ident):
    return f"/cr-donnees/brouillons/{ident}"


def corps(session, **extra):
    base = {"sessionId": str(session.pk), "participants": [], "textes": {"objectifs.objectifs": "Objectifs"}}
    base.update(extra)
    return base


@pytest.fixture
def s(referentiel):
    """S-2601 animee par f-a (Marie Fictive) et f-b (Jean INCONNU rattache a f-b)."""
    session = referentiel["S-2601"]
    Animation.objects.filter(session=session, nom_fichier__icontains="INCONNU").update(formateur_id="f-b")
    return session


@pytest.fixture
def cree(client, pdp_fidele, s):
    r = client("f-a").put(url("cr1"), corps(s), format="json")
    assert r.status_code == 200
    return r.json()["brouillon"]


def passer_le_verrou(client, de="f-a", a="f-b"):
    """Le createur detient le verrou (L2.3) : il le rend, le collegue le prend."""
    client(de).delete(f"{url('cr1')}/verrou")
    assert client(a).post(f"{url('cr1')}/verrou").status_code == 200


def test_un_deuxieme_formateur_adopte_le_compte_rendu_existant(client, s, cree):
    r = client("f-b").put(url("cr2"), corps(s, textes={"objectifs.objectifs": "Le mien"}), format="json")
    assert r.status_code == 409
    rep = r.json()
    assert rep["adoption"] is True and rep["conflit"] is True and rep["ecrit"] is False
    assert rep["brouillon"]["revision"] == cree["revision"]
    assert rep["brouillon"]["textes"] == {"objectifs.objectifs": "Objectifs"}
    assert not Brouillon.objects.filter(ident="cr2").exists()


def test_un_co_formateur_ecrit_le_compte_rendu_partage(client, s, cree):
    passer_le_verrou(client)
    r = client("f-b").put(url("cr1"), corps(s, revision=cree["revision"],
                                            textes={"objectifs.objectifs": "Complete"}), format="json")
    assert r.status_code == 200
    assert r.json()["brouillon"]["revision"] == cree["revision"] + 1
    b = Brouillon.objects.get(ident="cr1")
    assert (b.owner, b.session_id) == ("f-a", s.pk)
    assert Brouillon.objects.filter(ident="cr1").count() == 1
    assert client("f-b").get(url("cr1")).json()["textes"] == {"objectifs.objectifs": "Complete"}


def test_une_copie_perimee_du_co_formateur_est_refusee(client, s, cree):
    client("f-a").put(url("cr1"), corps(s, revision=cree["revision"]), format="json")
    passer_le_verrou(client)
    r = client("f-b").put(url("cr1"), corps(s, revision=cree["revision"]), format="json")
    assert r.status_code == 409 and not r.json().get("adoption")


def test_le_co_formateur_le_voit_dans_sa_liste(client, s, cree):
    contenus = client("f-b").get("/cr-donnees/brouillons").json()["brouillons"]
    assert [b.get("revision") for b in contenus if b.get("sessionId") == str(s.pk)] == [cree["revision"]]


def test_un_compte_rendu_partage_reste_sur_sa_session(client, referentiel, s, cree):
    autre = referentiel["S-2602"]
    r = client("f-a").put(url("cr1"), corps(autre, revision=cree["revision"]), format="json")
    assert r.status_code == 400
    assert Brouillon.objects.get(ident="cr1").session_id == s.pk


def test_la_suppression_vaut_pour_tous_les_formateurs(client, s, cree):
    passer_le_verrou(client)
    assert client("f-b").delete(url("cr1")).status_code in (200, 204)
    assert not Brouillon.objects.filter(ident="cr1").exists()
    assert set(Suppression.objects.filter(ident="cr1").values_list("owner", flat=True)) == {"f-a", "f-b"}
    # La copie du poste de f-b ne le fait pas revenir.
    r = client("f-b").put(url("cr1"), corps(s, revision=cree["revision"]), format="json")
    assert r.status_code in (200, 409) and not Brouillon.objects.filter(ident="cr1").exists()


def test_la_copie_de_l_equipe_technique_ne_se_rattache_pas(client, s, cree):
    r = client("tech").put(url("cr1"), corps(s, revision=cree["revision"]), format="json")
    assert r.status_code == 200
    assert Brouillon.objects.get(owner="tech", ident="cr1").session_id is None
    assert Brouillon.objects.get(owner="f-a", ident="cr1").session_id == s.pk


def test_la_copie_de_l_equipe_technique_porte_les_formateurs_de_l_original(client, s, cree):
    assert client("tech").put(url("cr1"), corps(s, revision=cree["revision"]), format="json").status_code == 200
    animateurs = ["Marie Fictive", "Paul Autre"]  # noms des profils, pas du planning
    rep = client("tech").get("/cr-donnees/brouillons").json()
    assert sorted(rep["formateurs"]["cr1"]) == animateurs


def test_sans_profil_ni_session_le_formateur_saisi_sert_de_nom(client, pdp_fidele):
    stockage.ecrire("inconnu-x", "libre", {"_id": "libre", "formateur": "Jean Saisi"})
    rep = client("lect").get("/cr-donnees/brouillons").json()
    assert rep["formateurs"]["libre"] == ["Jean Saisi"]


def test_deux_creations_simultanees_finissent_en_adoption(client, pdp_fidele, s):
    vrai = stockage.ecrire

    def course(owner, ident, contenu, session=None):
        # Le collegue cree le sien entre la verification et l'ecriture.
        if session is not None and not Brouillon.objects.filter(session=session).exists():
            vrai("f-a", "cr-a", {"sessionId": str(s.pk)}, session=session)
            raise IntegrityError("session deja liee")
        return vrai(owner, ident, contenu, session=session)

    with mock.patch.object(stockage, "ecrire", side_effect=course):
        r = client("f-b").put(url("cr-b"), corps(s), format="json")
    assert r.status_code == 409 and r.json()["adoption"] is True
    assert list(Brouillon.objects.filter(session=s).values_list("ident", flat=True)) == ["cr-a"]


# ── Negatifs ───────────────────────────────────────────────────────────

def test_un_formateur_d_une_autre_session_n_y_touche_pas(client, s, cree):
    c = client("f-c")
    assert c.get(url("cr1")).status_code in (403, 404)
    assert c.put(url("cr1"), corps(s, revision=cree["revision"]), format="json").status_code == 403
    assert c.delete(url("cr1")).status_code in (200, 204, 403)
    assert Brouillon.objects.filter(ident="cr1").exists()
    assert all(b.get("sessionId") != str(s.pk)
               for b in c.get("/cr-donnees/brouillons").json()["brouillons"])


def test_le_createur_retire_de_la_session_perd_ses_droits(client, s, cree):
    Animation.objects.filter(session=s, formateur_id="f-a").update(formateur_id="")
    c = client("f-a")
    assert c.get(url("cr1")).status_code == 403
    assert c.put(url("cr1"), corps(s, revision=cree["revision"]), format="json").status_code == 403
    assert c.delete(url("cr1")).status_code == 403
    assert Brouillon.objects.filter(ident="cr1").exists()


def test_le_lecteur_ne_l_ecrit_pas(client, s, cree):
    assert client("lect").put(url("cr1"), corps(s, revision=cree["revision"]), format="json").status_code == 403
    assert Brouillon.objects.get(ident="cr1").contenu["revision"] == cree["revision"]


def test_la_liste_ne_double_pas_un_id_deja_a_soi(client, s, cree):
    """Un brouillon a soi du meme id masque le partage, comme pour l'equipe technique."""
    stockage.ecrire("f-b", "cr1", {"_id": "cr1", "textes": {"objectifs.objectifs": "Le mien"}})
    contenus = client("f-b").get("/cr-donnees/brouillons").json()["brouillons"]
    assert [b["textes"] for b in contenus] == [{"objectifs.objectifs": "Le mien"}]


# ── Lecteur des comptes rendus (audit 2026-11, g7) ──────────────────────

def test_le_lecteur_liste_tous_les_comptes_rendus_avec_leurs_formateurs(client, s, cree):
    stockage.ecrire("f-c", "perso", {"_id": "perso", "textes": {}})
    rep = client("lect").get("/cr-donnees/brouillons").json()
    assert len(rep["brouillons"]) == 2
    assert sorted(rep["formateurs"]) == ["cr1", "perso"]
    # cr1 : les animateurs de sa session ; perso, sans session : son auteur.
    assert len(rep["formateurs"]["cr1"]) == 2
    assert rep["formateurs"]["perso"] and rep["formateurs"]["perso"] != rep["formateurs"]["cr1"]


def test_le_lecteur_ouvre_le_compte_rendu_d_un_formateur(client, s, cree):
    r = client("lect").get(url("cr1"))
    assert r.status_code == 200
    assert r.json()["textes"] == {"objectifs.objectifs": "Objectifs"}


def test_negatif_le_lecteur_ne_supprime_pas(client, s, cree):
    assert client("lect").delete(url("cr1")).status_code == 403
    assert Brouillon.objects.filter(ident="cr1").exists()


def test_negatif_le_lecteur_n_envoie_pas_de_photo(client, pdp_fidele):
    r = client("lect").post("/apercu/photo", data=bytes([0xFF, 0xD8, 0xFF]), content_type="image/jpeg")
    assert r.status_code == 403


def test_negatif_le_lecteur_ne_demande_pas_de_redaction(client, pdp_fidele):
    r = client("lect").post("/apercu/redaction", {"type": "fiche", "participant": {}}, format="json")
    assert r.status_code == 403


def test_negatif_le_lecteur_ne_cree_pas_de_compte_rendu_sans_session(client, pdp_fidele):
    r = client("lect").put(url("libre"), {"horsCatalogue": True, "textes": {}}, format="json")
    assert r.status_code == 403
    assert not Brouillon.objects.filter(ident="libre").exists()


def test_negatif_le_lecteur_ne_garde_pas_le_verrou_en_vie(client, s, cree):
    assert client("lect").patch(f"{url('cr1')}/verrou", {"saisie": True}, format="json").status_code == 403


# Formateur qui lit aussi tous les comptes rendus (trainer + lecteur_cr) :
# ceux des autres, hors partage, sont en consultation.

def test_le_formateur_lecteur_voit_en_consultation_les_comptes_rendus_d_autrui(client, s, cree):
    stockage.ecrire("fl", "le-mien", {"_id": "le-mien", "textes": {}})
    rep = client("fl").get("/cr-donnees/brouillons").json()
    assert len(rep["brouillons"]) == 2
    assert rep["consultation"] == ["cr1"]
    assert client("fl").get(url("cr1")).status_code == 200


def test_negatif_le_formateur_lecteur_ne_modifie_pas_le_compte_rendu_d_autrui(client, s, cree):
    c = client("fl")
    assert c.put(url("cr1"), corps(s, revision=cree["revision"]), format="json").status_code == 403
    assert c.delete(url("cr1")).status_code == 403
    assert list(Brouillon.objects.values_list("owner", "ident")) == [("f-a", "cr1")]
    assert Brouillon.objects.get(ident="cr1").contenu["revision"] == cree["revision"]


def test_negatif_le_formateur_lecteur_ne_copie_pas_un_brouillon_sans_session(client, pdp_fidele):
    stockage.ecrire("f-c", "perso", {"_id": "perso", "horsCatalogue": True, "textes": {"bilan": "A"}})
    r = client("fl").put(url("perso"), {"horsCatalogue": True, "textes": {"bilan": "B"}}, format="json")
    assert r.status_code == 403
    assert list(Brouillon.objects.values_list("owner", flat=True)) == ["f-c"]


def test_le_formateur_lecteur_ecrit_toujours_les_siens(client, pdp_fidele, referentiel):
    session = referentiel["S-2603"]
    Animation.objects.filter(session=session, formateur_id="f-b").update(formateur_id="fl")
    r = client("fl").put(url("a-moi"), corps(session, textes={"bilan": "B"}), format="json")
    assert r.status_code == 200
    assert client("fl").get("/cr-donnees/brouillons").json()["consultation"] == []


def test_l_equipe_technique_n_est_pas_en_consultation(client, s, cree):
    assert client("tech").get("/cr-donnees/brouillons").json()["consultation"] == []


def test_negatif_un_formateur_ne_voit_toujours_que_les_siens(client, s, cree):
    stockage.ecrire("f-c", "perso", {"_id": "perso", "textes": {}})
    rep = client("f-a").get("/cr-donnees/brouillons").json()
    assert len(rep["brouillons"]) == 1 and list(rep["formateurs"]) == ["cr1"]
    assert client("f-a").get(url("perso")).status_code == 404


def test_le_formateur_lecteur_co_formateur_ecrit_le_compte_rendu_partage(client, s, cree):
    Animation.objects.filter(session=s, formateur_id="f-b").update(formateur_id="fl")
    passer_le_verrou(client, a="fl")
    c = client("fl")
    assert c.put(url("cr1"), corps(s, revision=cree["revision"]), format="json").status_code == 200
    assert c.get("/cr-donnees/brouillons").json()["consultation"] == []
    assert list(Brouillon.objects.values_list("owner", "ident")) == [("f-a", "cr1")]


def test_le_lecteur_lit_l_original_pas_la_copie_plus_recente_de_l_equipe_technique(client, s, cree):
    assert client("tech").put(url("cr1"), corps(s, revision=cree["revision"]), format="json").status_code == 200
    copie = Brouillon.objects.get(owner="tech", ident="cr1")
    copie.contenu = {**copie.contenu, "textes": {"objectifs.objectifs": "Copie technique"}}
    copie.save()
    animateurs = ["Marie Fictive", "Paul Autre"]  # noms des profils, pas du planning
    for qui in ("lect", "fl"):
        c = client(qui)
        assert c.get(url("cr1")).json()["textes"]["objectifs.objectifs"] == "Objectifs"
        rep = c.get("/cr-donnees/brouillons").json()
        (lu,) = rep["brouillons"]
        assert lu["textes"]["objectifs.objectifs"] == "Objectifs"
        assert sorted(rep["formateurs"]["cr1"]) == animateurs


def test_un_formateur_porte_le_meme_nom_avec_ou_sans_session(client, s, cree):
    stockage.ecrire("f-a", "libre", {"_id": "libre", "horsCatalogue": True, "textes": {}})
    rep = client("lect").get("/cr-donnees/brouillons").json()
    assert rep["formateurs"]["libre"] == ["Marie Fictive"]
    assert "Marie Fictive" in rep["formateurs"]["cr1"]
