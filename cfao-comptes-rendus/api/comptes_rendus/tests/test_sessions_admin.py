"""Correction a la main d'une session (D3, T4) : admin_referentiel seul, garde-fous, trace."""
import pytest

from comptes_rendus.models import Animation, Appel, Brouillon, CorrectionSession, Formation, HistoriqueEnAjoutSeul, Presence, \
    Stagiaire
from comptes_rendus.models import Session as SessionFormation

BASE = "/cr-donnees/administration/sessions"


@pytest.fixture
def adm(client, pdp_fidele, referentiel):
    return client("adm")


def url(session, suite=""):
    return f"{BASE}/{session.pk}{suite}"


def inscrit(session, nom):
    return str(session.inscriptions.get(stagiaire__nom=nom).pk)


# ── Droits ────────────────────────────────────────────────────────────

@pytest.mark.parametrize("qui", ["f-a", "lect", "fl", "tech", "inconnu"])
def test_seul_l_administrateur_du_referentiel_corrige(client, pdp_fidele, referentiel, qui):
    s = referentiel["S-2601"]
    c = client(qui)
    assert c.get(url(s)).status_code == 403
    assert c.patch(url(s), {"lieu": "Ailleurs"}, format="json").status_code == 403
    assert c.post(url(s, "/stagiaires"), {"nom": "X"}, format="json").status_code == 403
    assert c.post(url(s, "/animateurs"), {"nom": "X"}, format="json").status_code == 403
    assert c.delete(url(s, f"/stagiaires/{inscrit(s, 'DUPONT')}")).status_code == 403
    assert c.patch(url(s, f"/stagiaires/{inscrit(s, 'DUPONT')}"), {"absent": True}, format="json").status_code == 403
    anim = s.animations.first()
    assert c.patch(url(s, f"/animateurs/{anim.pk}"), {"externe": True}, format="json").status_code == 403
    assert c.delete(url(s, f"/animateurs/{anim.pk}")).status_code == 403
    s.refresh_from_db()
    assert s.lieu != "Ailleurs" and not CorrectionSession.objects.exists()


def test_negatif_un_anonyme_est_refuse(anonyme, referentiel):
    s = referentiel["S-2601"]
    assert anonyme.get(url(s)).status_code in (401, 403)
    assert anonyme.patch(url(s), {"lieu": "Ailleurs"}, format="json").status_code in (401, 403)
    assert not CorrectionSession.objects.exists()


def test_session_inconnue(adm):
    assert adm.get(f"{BASE}/999999").status_code == 404
    assert adm.get(f"{BASE}/abc").status_code == 404


def test_la_fiche_montre_la_session_et_ses_droits(adm, referentiel):
    corps = adm.get(url(referentiel["S-2601"])).json()
    assert corps["session"]["codeSession"] == "S-2601"
    assert corps["modifiable"] == {"entete": True, "dates": True, "animateurs": True, "stagiaires": True}
    assert corps["motifs"] == [] and corps["corrections"] == []
    assert {"f-a", "f-b", "f-c", "fl"} == {f["id"] for f in corps["formateurs"]}
    assert all(p["retirable"] for p in corps["session"]["participants"])
    assert all(a["pk"].isdigit() and "externe" in a for a in corps["session"]["animateurs"])
    assert corps["limites"]["joursMax"] == 5 and corps["limites"]["nom"] > 0


# ── En-tete et dates ──────────────────────────────────────────────────

def test_corriger_lieu_pays_et_dates_laisse_une_trace(adm, referentiel):
    s = referentiel["S-2601"]
    r = adm.patch(url(s), {"lieu": "  Yaoundé ", "pays": "cameroun", "debut": "2026-02-03", "fin": "2026-02-05"},
                  format="json")
    assert r.status_code == 200
    s.refresh_from_db()
    assert (s.lieu, s.numero, str(s.debut), str(s.fin)) == ("Yaoundé", "S-2601", "2026-02-03", "2026-02-05")
    trace = r.json()["corrections"][0]
    assert trace["auteur"] == "adm" and trace["auteurNom"] == "Admin DEV1"
    assert {c["champ"] for c in trace["changements"]} >= {"lieu", "debut", "fin"}


def test_rien_ne_change_rien_n_est_trace(adm, referentiel):
    s = referentiel["S-2601"]
    assert adm.patch(url(s), {"lieu": s.lieu}, format="json").status_code == 200
    assert not CorrectionSession.objects.exists()


def test_le_numero_ne_change_pas(adm, referentiel):
    s = referentiel["S-2601"]
    adm.patch(url(s), {"numero": "S-9999", "lieu": "Kribi"}, format="json")
    s.refresh_from_db()
    assert s.numero == "S-2601" and s.lieu == "Kribi"


@pytest.mark.parametrize("dates", [
    {"debut": "2026-02-05", "fin": "2026-02-02"},
    {"debut": "2026-02-02", "fin": "2026-02-08"},
    {"debut": "02/02/2026"},
])
def test_des_dates_invalides_sont_refusees(adm, referentiel, dates):
    assert adm.patch(url(referentiel["S-2601"]), dates, format="json").status_code == 400


def test_une_date_qui_cree_un_doublon_est_refusee(adm, referentiel):
    s = referentiel["S-2601"]
    SessionFormation.objects.create(numero="S-2601", debut="2026-05-04", fin="2026-05-05")
    r = adm.patch(url(s), {"debut": "2026-05-04", "fin": "2026-05-05"}, format="json")
    assert r.status_code == 409


def test_les_dates_sont_figees_des_qu_un_compte_rendu_existe(adm, referentiel):
    s = referentiel["S-2601"]
    Brouillon.objects.create(owner="f-a", ident="cr1", contenu={"sessionId": str(s.pk)}, modifie_le="2099-01-01")
    corps = adm.get(url(s)).json()
    assert corps["modifiable"]["dates"] is False and corps["motifs"] == ["commencee"]
    assert adm.patch(url(s), {"debut": "2026-02-03"}, format="json").status_code == 409
    assert adm.patch(url(s), {"lieu": "Kribi"}, format="json").status_code == 200


def test_les_dates_sont_figees_des_qu_un_appel_existe(adm, referentiel):
    s = referentiel["S-2601"]
    Appel.objects.create(session=s, jour=s.debut)
    assert adm.patch(url(s), {"fin": "2026-02-05"}, format="json").status_code == 409


def test_le_libelle_ne_se_corrige_que_sans_formation(adm, referentiel):
    s = referentiel["S-2602"]  # sans Reference : pas de formation liee
    assert s.formation is None
    assert adm.patch(url(s), {"libelle": "Freinage corrigé"}, format="json").status_code == 200
    s.refresh_from_db()
    assert s.libelle_fichier == "Freinage corrigé"
    lie = referentiel["S-2601"]
    assert adm.patch(url(lie), {"libelle": "Autre"}, format="json").status_code == 400


def test_rattacher_une_formation_existante(adm, referentiel):
    s = referentiel["S-2602"]
    code = Formation.objects.first().code
    assert adm.patch(url(s), {"formation": "INCONNUE"}, format="json").status_code == 400
    assert adm.patch(url(s), {"formation": code}, format="json").status_code == 200
    s.refresh_from_db()
    assert s.formation.code == code


def test_une_session_du_planning_ne_corrige_que_ses_stagiaires(adm, referentiel):
    s = referentiel["S-2603"]
    SessionFormation.objects.filter(pk=s.pk).update(source=SessionFormation.PLANNING)
    corps = adm.get(url(s)).json()
    assert corps["motifs"] == ["planning"]
    assert corps["modifiable"] == {"entete": False, "dates": False, "animateurs": False, "stagiaires": True}
    assert adm.patch(url(s), {"lieu": "Ailleurs"}, format="json").status_code == 409
    assert adm.post(url(s, "/animateurs"), {"nom": "Nouveau"}, format="json").status_code == 409
    assert adm.post(url(s, "/stagiaires"), {"nom": "Neuf", "prenom": "Ana", "pays": "Gabon"},
                    format="json").status_code == 201


# ── Animateurs ────────────────────────────────────────────────────────

def test_ajouter_rattacher_et_retirer_un_animateur(adm, referentiel):
    s = referentiel["S-2602"]
    r = adm.post(url(s, "/animateurs"), {"nom": "Paul AUTRE", "formateurId": "f-b"}, format="json")
    assert r.status_code == 201
    a = s.animations.get(nom_fichier="Paul AUTRE")
    assert a.formateur_id == "f-b" and a.externe is False
    assert adm.post(url(s, "/animateurs"), {"nom": "paul autre"}, format="json").status_code == 409
    assert adm.patch(url(s, f"/animateurs/{a.pk}"), {"externe": True}, format="json").status_code == 200
    a.refresh_from_db()
    assert a.externe is True
    assert adm.delete(url(s, f"/animateurs/{a.pk}")).status_code == 200
    assert not s.animations.filter(pk=a.pk).exists()
    assert CorrectionSession.objects.filter(session=s).count() == 3


def test_la_trace_nomme_le_compte_rattache(adm, referentiel):
    s = referentiel["S-2602"]
    a = s.animations.first()
    r = adm.patch(url(s, f"/animateurs/{a.pk}"), {"formateurId": "f-b"}, format="json")
    assert r.status_code == 200
    noms = {f["id"]: f["nom"] for f in r.json()["formateurs"]}
    change = next(c for c in r.json()["corrections"][0]["changements"] if c["champ"].startswith("compte de"))
    assert change["apres"] == noms["f-b"] != "f-b"


def test_l_auteur_du_compte_rendu_ne_perd_pas_son_compte_rendu(adm, referentiel):
    s = referentiel["S-2602"]
    a = s.animations.get(formateur_id="f-a")
    Brouillon.objects.create(owner="f-a", ident="cr", contenu={"sessionId": str(s.pk)}, modifie_le="x", session=s)
    r = adm.delete(url(s, f"/animateurs/{a.pk}"))
    assert r.status_code == 409 and r.json()["code"] == "auteur"
    assert adm.patch(url(s, f"/animateurs/{a.pk}"), {"formateurId": "f-b"}, format="json").status_code == 409
    a.refresh_from_db()
    assert a.formateur_id == "f-a"
    # Changer seulement « externe » reste permis.
    assert adm.patch(url(s, f"/animateurs/{a.pk}"), {"externe": True}, format="json").status_code == 200


def test_l_auteur_qui_anime_sous_une_autre_ligne_peut_perdre_un_doublon(adm, referentiel):
    s = referentiel["S-2602"]
    a = s.animations.get(formateur_id="f-a")
    Animation.objects.create(session=s, nom_fichier="Doublon", formateur_id="f-a")
    Brouillon.objects.create(owner="f-a", ident="cr", contenu={"sessionId": str(s.pk)}, modifie_le="x", session=s)
    assert adm.delete(url(s, f"/animateurs/{a.pk}")).status_code in (200, 204)


def test_un_compte_formateur_inconnu_est_refuse(adm, referentiel):
    s = referentiel["S-2602"]
    assert adm.post(url(s, "/animateurs"), {"nom": "X", "formateurId": "adm"}, format="json").status_code == 400
    a = s.animations.first()
    assert adm.patch(url(s, f"/animateurs/{a.pk}"), {"formateurId": "zzz"}, format="json").status_code == 400


def test_un_animateur_d_une_autre_session_est_introuvable(adm, referentiel):
    autre = referentiel["S-2603"].animations.first()
    assert adm.delete(url(referentiel["S-2601"], f"/animateurs/{autre.pk}")).status_code == 404


# ── Stagiaires ────────────────────────────────────────────────────────

def test_ajouter_un_stagiaire(adm, referentiel):
    s = referentiel["S-2601"]
    r = adm.post(url(s, "/stagiaires"), {"nom": "nouveau", "prenom": "jean", "pays": "cameroun"}, format="json")
    assert r.status_code == 201
    assert any(p["nom"] == "NOUVEAU" for p in r.json()["session"]["participants"])
    assert adm.post(url(s, "/stagiaires"), {"nom": "Nouveau", "prenom": "Jean", "pays": "Cameroun"},
                    format="json").status_code == 409
    assert adm.post(url(s, "/stagiaires"), {"nom": "  "}, format="json").status_code == 400


def test_retirer_un_stagiaire_non_cite(adm, referentiel):
    s = referentiel["S-2601"]
    assert adm.delete(url(s, f"/stagiaires/{inscrit(s, 'DUPONT')}")).status_code == 200
    assert not s.inscriptions.filter(stagiaire__nom="DUPONT").exists()


def test_un_stagiaire_ajoute_puis_retire_ne_laisse_pas_de_fiche(adm, referentiel):
    s = referentiel["S-2601"]
    adm.post(url(s, "/stagiaires"), {"nom": "Erreur", "prenom": "Ana", "pays": "Gabon"}, format="json")
    assert Stagiaire.objects.filter(nom="ERREUR").exists()
    assert adm.delete(url(s, f"/stagiaires/{inscrit(s, 'ERREUR')}")).status_code == 200
    assert not Stagiaire.objects.filter(nom="ERREUR").exists()


def test_un_stagiaire_cite_par_un_compte_rendu_ne_se_retire_pas(adm, referentiel):
    s = referentiel["S-2601"]
    i = inscrit(s, "DUPONT")
    Brouillon.objects.create(owner="f-a", ident="cr1", modifie_le="2099-01-01",
                             contenu={"sessionId": str(s.pk), "participants": [{"id": i}]})
    corps = adm.get(url(s)).json()
    assert next(p for p in corps["session"]["participants"] if p["id"] == i)["retirable"] is False
    assert adm.delete(url(s, f"/stagiaires/{i}")).json()["code"] == "cite"
    assert adm.patch(url(s, f"/stagiaires/{i}"), {"absent": True}, format="json").status_code == 200
    assert s.inscriptions.get(pk=int(i)).absent is True


def test_un_stagiaire_deja_appele_ne_se_retire_pas(adm, referentiel):
    s = referentiel["S-2601"]
    i = inscrit(s, "DURAND")
    Presence.objects.create(appel=Appel.objects.create(session=s, jour=s.debut), inscription_id=int(i), statut="")
    assert adm.delete(url(s, f"/stagiaires/{i}")).status_code == 409


def test_absent_doit_etre_un_booleen(adm, referentiel):
    s = referentiel["S-2601"]
    assert adm.patch(url(s, f"/stagiaires/{inscrit(s, 'DUPONT')}"), {"absent": "oui"},
                     format="json").status_code == 400


# ── Trace ─────────────────────────────────────────────────────────────

def test_la_trace_est_en_ajout_seul_et_survit_a_la_session(adm, referentiel):
    s = referentiel["S-2602"]
    adm.patch(url(s), {"lieu": "Bouaké"}, format="json")
    t = CorrectionSession.objects.get()
    t.auteur = "pirate"
    with pytest.raises(HistoriqueEnAjoutSeul):
        t.save()
    with pytest.raises(HistoriqueEnAjoutSeul):
        t.delete()
    s.delete()
    t = CorrectionSession.objects.get()
    assert t.session is None and t.numero == "S-2602"


def test_une_session_du_planning_commencee_l_annonce(adm, referentiel):
    # Les stagiaires y restent corrigeables : l'ecran doit dire que les CR deja crees gardent leur copie.
    s = referentiel["S-2603"]
    SessionFormation.objects.filter(pk=s.pk).update(source=SessionFormation.PLANNING)
    Brouillon.objects.create(owner="f-a", ident="cr1", contenu={"sessionId": str(s.pk)}, modifie_le="2099-01-01")
    assert adm.get(url(s)).json()["motifs"] == ["planning", "commencee"]
