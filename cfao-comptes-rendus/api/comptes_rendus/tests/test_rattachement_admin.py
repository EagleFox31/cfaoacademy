"""Comptes rendus hors session (11/12) : consultation seule pour le formateur,
rattachement a la main par l'administrateur du referentiel."""
import pytest

from comptes_rendus import historique
from comptes_rendus.models import Brouillon

LISTE = "/cr-donnees/administration/comptes-rendus/non-rattaches"


def rattacher_url(pk):
    return f"{LISTE}/{pk}/rattacher"


def url(ident):
    return f"/cr-donnees/brouillons/{ident}"


def manuel(ident="man1", owner="f-a", **extra):
    contenu = {"sessionId": "manuel-1700000000", "manuel": True, "codeFormation": "ABC-101",
               "intitule": "Saisie libre", "debut": "2026-02-02", "fin": "2026-02-04",
               "participants": [], "revision": 2, "textes": {"bilan": "Texte du formateur"}}
    contenu.update(extra)
    return Brouillon.objects.create(owner=owner, ident=ident, contenu=contenu, modifie_le="2026-02-05T10:00:00.000Z")


# ── Liste ──────────────────────────────────────────────────────────────

def test_l_administrateur_voit_les_hors_session_avec_la_session_proposee(client, pdp_fidele, referentiel):
    b = manuel()
    rep = client("adm").get(LISTE)
    assert rep.status_code == 200
    (ligne,) = rep.json()["comptesRendus"]
    assert ligne["brouillon"] == b.pk and ligne["auteur"] == "Marie Fictive"
    assert ligne["proposition"] == {"session": referentiel["S-2601"].pk, "numero": "S-2601"}
    assert "textes" not in ligne


@pytest.mark.parametrize("qui", ["f-a", "lect"])
def test_negatif_ni_formateur_ni_lecteur_ne_listent_ni_ne_rattachent(client, pdp_fidele, referentiel, qui):
    b = manuel()
    assert client(qui).get(LISTE).status_code == 403
    rep = client(qui).post(rattacher_url(b.pk), {"session": referentiel["S-2601"].pk}, format="json")
    assert rep.status_code == 403
    b.refresh_from_db()
    assert b.session_id is None


# ── Rattachement ───────────────────────────────────────────────────────

def test_rattacher_depuis_la_proposition_reimpose_et_note_l_historique(client, pdp_fidele, referentiel):
    b = manuel()
    s = referentiel["S-2601"]
    rep = client("adm").post(rattacher_url(b.pk), {"session": s.pk}, format="json")
    assert rep.status_code == 200 and rep.json()["session"] == "S-2601"
    b.refresh_from_db()
    assert b.session_id == s.pk and b.owner == "f-a"
    assert b.contenu["sessionId"] == str(s.pk) and b.contenu["numeroSession"] == "S-2601"
    assert "manuel" not in b.contenu and b.contenu["revision"] == 3
    assert b.contenu["textes"] == {"bilan": "Texte du formateur"}
    lignes = historique.lire(b)
    assert len(lignes) == 1 and lignes[0]["auteurNom"] == "Admin DEV1"
    # Rattache : le formateur le lit et le modifie comme tout compte rendu partage.
    assert client("adm").get(LISTE).json()["comptesRendus"] == []


def test_rattacher_par_numero_de_session(client, pdp_fidele, referentiel):
    b = manuel(codeFormation="", debut="")
    rep = client("adm").post(rattacher_url(b.pk), {"numero": "s-2602"}, format="json")
    assert rep.status_code == 200
    b.refresh_from_db()
    assert b.session_id == referentiel["S-2602"].pk


@pytest.mark.parametrize("cas, motif", [
    ("deja", "déjà rattaché"),
    ("pourvue", "a déjà son compte rendu"),
    ("auteur", "l'auteur n'anime pas la session S-2603"),
    ("stagiaire", "inscrivez d'abord les stagiaires"),
    ("introuvable", "session introuvable"),
])
def test_negatif_les_garde_fous_de_la_reprise_s_appliquent(client, pdp_fidele, referentiel, cas, motif):
    s = referentiel["S-2603" if cas == "auteur" else "S-2601"]
    b = manuel(participants=[{"nom": "INCONNU", "prenom": "Zed"}] if cas == "stagiaire" else [])
    if cas == "deja":
        Brouillon.objects.filter(pk=b.pk).update(session=s)
    if cas == "pourvue":
        manuel("autre", sessionId=str(s.pk))
        Brouillon.objects.filter(ident="autre").update(session=s)
    corps = {"numero": "S-9999"} if cas == "introuvable" else {"session": s.pk}
    avant = Brouillon.objects.get(pk=b.pk).contenu
    rep = client("adm").post(rattacher_url(b.pk), corps, format="json")
    assert rep.status_code == 400 and motif in rep.json()["erreur"]
    b.refresh_from_db()
    assert b.contenu == avant
    assert not historique.lire(b)


# ── Formateur : consultation seule ─────────────────────────────────────

def test_negatif_le_formateur_ne_cree_pas_de_compte_rendu_sans_session(client, pdp_fidele, referentiel):
    rep = client("f-a").put(url("neuf"), {"sessionId": "manuel-1700000001", "manuel": True}, format="json")
    assert rep.status_code == 400 and "hors session" in rep.json()["erreur"]
    assert not Brouillon.objects.filter(ident="neuf").exists()


def test_negatif_le_formateur_ne_modifie_ni_ne_supprime_un_hors_session(client, pdp_fidele, referentiel):
    b = manuel()
    avant = dict(b.contenu)
    c = client("f-a")
    assert c.get(url("man1")).status_code == 200
    assert c.put(url("man1"), {**avant, "revision": 3, "textes": {}}, format="json").status_code == 400
    assert c.delete(url("man1")).status_code == 400
    b.refresh_from_db()
    assert b.contenu == avant


def test_negatif_le_formateur_ne_rattache_pas_lui_meme_un_hors_session(client, pdp_fidele, referentiel):
    b = manuel()
    avant = dict(b.contenu)
    s = referentiel["S-2601"]
    rep = client("f-a").put(url("man1"), {"sessionId": str(s.pk), "revision": 3,
                                          "textes": {"bilan": "ECRASE"}}, format="json")
    assert rep.status_code == 400 and "hors session" in rep.json()["erreur"]
    b.refresh_from_db()
    assert b.session_id is None and b.contenu == avant


def test_l_equipe_technique_garde_sa_copie_sans_session(client, pdp_fidele, referentiel):
    rep = client("tech").put(url("copie"), {"sessionId": "manuel-1700000002", "revision": 1}, format="json")
    assert rep.status_code == 200
    assert Brouillon.objects.get(ident="copie", owner="tech").session_id is None


# ── Revue R5g (m1, m6, m7) ─────────────────────────────────────────────

def test_une_session_pourvue_pendant_le_rattachement_est_refusee_proprement(client, pdp_fidele, referentiel,
                                                                           monkeypatch):
    from django.db import IntegrityError

    from comptes_rendus import reprise

    b = manuel()
    avant = dict(b.contenu)

    def concurrent(*_a, **_k):
        raise IntegrityError("UNIQUE constraint failed: comptes_rendus_brouillon.session_id")

    monkeypatch.setattr(reprise, "_ecrire", concurrent)
    rep = client("adm").post(rattacher_url(b.pk), {"session": referentiel["S-2601"].pk}, format="json")
    assert rep.status_code == 400
    assert rep.json()["erreur"] == "la session S-2601 a déjà son compte rendu"
    b.refresh_from_db()
    assert b.session_id is None and b.contenu == avant and historique.lire(b) == []


def test_un_contenu_qui_n_est_pas_un_objet_est_ignore_de_la_liste(client, pdp_fidele, referentiel):
    Brouillon.objects.create(owner="f-a", ident="casse", contenu=["pas", "un", "objet"],
                             modifie_le="2026-02-05T10:00:00.000Z")
    b = manuel()
    rep = client("adm").get(LISTE)
    assert rep.status_code == 200
    assert [l["brouillon"] for l in rep.json()["comptesRendus"]] == [b.pk]


def test_les_copies_de_l_equipe_technique_ne_sont_pas_a_rattacher(client, pdp_fidele, referentiel):
    manuel(ident="copie", owner="tech")
    b = manuel()
    lignes = client("adm").get(LISTE).json()["comptesRendus"]
    assert [l["brouillon"] for l in lignes] == [b.pk]
