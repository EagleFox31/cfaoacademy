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
