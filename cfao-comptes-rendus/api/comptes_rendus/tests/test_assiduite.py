"""Assiduité (L5) : calcul d'après les appels validés, report dans le compte rendu et dans la session.

Sessions fictives : S-2602 (09 au 13/03/2026, inscrits Kone et Zola), S-2601 (Dupont et Durand),
S-2603 (Martin). Les appels sont écrits directement en base ; seuls les validés comptent.
"""
from datetime import date

import pytest

from comptes_rendus import referentiel as ref
from comptes_rendus.appel import jours_d_appel
from comptes_rendus.assiduite import assiduite_session, assiduites
from comptes_rendus.models import Appel, Inscription, Presence


@pytest.fixture
def s2602(referentiel):
    return referentiel["S-2602"]


def ins(session):
    return {i.stagiaire.nom: i for i in Inscription.objects.filter(session=session).select_related("stagiaire")}


def appel(session, jour, statuts, etat=Appel.VALIDE):
    """Un appel avec une ligne par {inscription: statut}."""
    a = Appel.objects.create(session=session, jour=jour, etat=etat)
    for inscription, statut in statuts.items():
        Presence.objects.create(appel=a, inscription=inscription, statut=statut)
    return a


def sans_maj(a):
    return {k: v for k, v in a.items() if k != "maj"}


# ── Calcul ─────────────────────────────────────────────────────────────

def test_present_retard_absent_et_excuse_sont_comptes(s2602):
    i = ins(s2602)
    appel(s2602, date(2026, 3, 9), {i["KONE"]: "present", i["ZOLA"]: "absent"})
    appel(s2602, date(2026, 3, 10), {i["KONE"]: "retard", i["ZOLA"]: "absent_excuse"})
    appel(s2602, date(2026, 3, 11), {i["KONE"]: "absent_excuse", i["ZOLA"]: "present"})
    a = assiduite_session(s2602)
    assert sans_maj(a[i["KONE"].pk]) == {"jours": 3, "presences": 2, "retards": 1, "absences": 1, "excusees": 1}
    assert sans_maj(a[i["ZOLA"].pk]) == {"jours": 3, "presences": 1, "retards": 0, "absences": 2, "excusees": 1}


def test_un_appel_en_cours_est_ignore(s2602):
    i = ins(s2602)
    appel(s2602, date(2026, 3, 9), {i["KONE"]: "present"}, etat=Appel.EN_COURS)
    assert assiduite_session(s2602) == {}


def test_une_ligne_vide_n_est_pas_un_jour_releve(s2602):
    i = ins(s2602)
    appel(s2602, date(2026, 3, 9), {i["KONE"]: "", i["ZOLA"]: "present"})
    a = assiduite_session(s2602)
    assert i["KONE"].pk not in a and a[i["ZOLA"].pk]["jours"] == 1


def test_un_inscrit_absent_de_session_sans_ligne_compte_absent(s2602):
    i = ins(s2602)
    Inscription.objects.filter(pk=i["ZOLA"].pk).update(absent=True)
    appel(s2602, date(2026, 3, 9), {i["KONE"]: "present"})
    appel(s2602, date(2026, 3, 10), {})
    a = assiduite_session(s2602)
    assert sans_maj(a[i["ZOLA"].pk]) == {"jours": 2, "presences": 0, "retards": 0, "absences": 2, "excusees": 0}
    # L'inscrit présent n'est pas relevé le jour de l'appel vide.
    assert a[i["KONE"].pk]["jours"] == 1


def test_un_inscrit_ajoute_apres_la_validation_n_est_pas_releve(s2602):
    i = ins(s2602)
    appel(s2602, date(2026, 3, 9), {i["KONE"]: "present"})
    assert i["ZOLA"].pk not in assiduite_session(s2602)


def test_un_appel_hors_des_jours_retenus_est_ignore(s2602):
    """Après un réimport qui raccourcit la session, les appels des jours retirés ne comptent plus."""
    i = ins(s2602)
    appel(s2602, date(2026, 3, 9), {i["KONE"]: "present"})
    appel(s2602, date(2026, 3, 13), {i["KONE"]: "absent"})
    s2602.fin = date(2026, 3, 11)
    s2602.save()
    assert sans_maj(assiduite_session(s2602)[i["KONE"].pk]) == {
        "jours": 1, "presences": 1, "retards": 0, "absences": 0, "excusees": 0}


def test_maj_suit_la_derniere_modification_des_appels(s2602):
    i = ins(s2602)
    appel(s2602, date(2026, 3, 9), {i["KONE"]: "present"})
    avant = assiduite_session(s2602)[i["KONE"].pk]["maj"]
    deux = appel(s2602, date(2026, 3, 10), {i["KONE"]: "absent", i["ZOLA"]: "present"})
    apres = assiduite_session(s2602)
    assert apres[i["KONE"].pk]["maj"] == apres[i["ZOLA"].pk]["maj"] == deux.modifie_le.isoformat()
    assert apres[i["KONE"].pk]["maj"] > avant


def test_sans_appel_valide_le_resultat_est_vide(s2602):
    assert assiduites([s2602]) == {s2602.pk: {}}
    assert assiduites([]) == {}


def test_plusieurs_sessions_en_peu_de_requetes(referentiel, django_assert_max_num_queries):
    sessions = list(referentiel.values())
    for s in sessions:
        appel(s, jours_d_appel(s)[0], {inscription: "present" for inscription in ins(s).values()})
    with django_assert_max_num_queries(4):
        resultat = assiduites(sessions)
    assert set(resultat) == {s.pk for s in sessions}
    assert all(resultat[s.pk] for s in sessions)
    # Par identifiants aussi.
    assert assiduites([s.pk for s in sessions]) == resultat


# ── Session servie ─────────────────────────────────────────────────────

def test_session_json_porte_l_assiduite(s2602):
    i = ins(s2602)
    appel(s2602, date(2026, 3, 9), {i["KONE"]: "retard", i["ZOLA"]: "absent"})
    par_nom = {p["nom"]: p for p in ref.session_json(s2602)["participants"]}
    assert sans_maj(par_nom["KONE"]["assiduite"]) == {"jours": 1, "presences": 1, "retards": 1, "absences": 0, "excusees": 0}
    assert par_nom["ZOLA"]["assiduite"]["absences"] == 1


def test_session_json_sans_appel_donne_none(s2602):
    assert all(p["assiduite"] is None for p in ref.session_json(s2602)["participants"])


def test_la_liste_des_sessions_porte_l_assiduite(client, pdp_fidele, referentiel):
    s = referentiel["S-2602"]
    i = ins(s)
    appel(s, date(2026, 3, 9), {i["KONE"]: "present"})
    r = client("adm").get("/cr-donnees/sessions")
    assert r.status_code == 200
    par_session = {x["codeSession"]: x for x in r.json()["sessions"]}
    kone = [p for p in par_session["S-2602"]["participants"] if p["nom"] == "KONE"][0]
    assert kone["assiduite"]["presences"] == 1
    assert all(p["assiduite"] is None for p in par_session["S-2601"]["participants"])


# ── reimposer ──────────────────────────────────────────────────────────

def contenu(session, **par_nom):
    """Un contenu de compte rendu : un participant par inscrit, avec les surcharges {nom: {...}}."""
    return {"sessionId": str(session.pk),
            "participants": [{"id": str(x.pk), "nom": n, "prenom": "", "present": True, **par_nom.get(n, {})}
                             for n, x in ins(session).items()]}


def participants(sortie):
    return {p["nom"]: p for p in sortie["participants"]}


def test_reimposer_force_present_selon_l_appel(s2602):
    i = ins(s2602)
    appel(s2602, date(2026, 3, 9), {i["KONE"]: "absent", i["ZOLA"]: "retard"})
    p = participants(ref.reimposer(contenu(s2602), s2602))
    assert p["KONE"]["present"] is False and p["KONE"]["assiduite"]["presences"] == 0
    assert p["ZOLA"]["present"] is True and p["ZOLA"]["assiduite"]["retards"] == 1


def test_reimposer_force_present_meme_si_le_formateur_l_avait_decoche(s2602):
    i = ins(s2602)
    appel(s2602, date(2026, 3, 9), {i["KONE"]: "present", i["ZOLA"]: "present"})
    p = participants(ref.reimposer(contenu(s2602, KONE={"present": False}), s2602))
    assert p["KONE"]["present"] is True


def test_reimposer_sans_appel_laisse_present_et_retire_assiduite(s2602):
    brut = contenu(s2602, KONE={"present": False}, ZOLA={"assiduite": {"jours": 4, "presences": 4}})
    p = participants(ref.reimposer(brut, s2602))
    assert p["KONE"]["present"] is False and "assiduite" not in p["KONE"]
    assert p["ZOLA"]["present"] is True and "assiduite" not in p["ZOLA"]


def test_reimposer_un_inscrit_non_releve_garde_sa_case(s2602):
    i = ins(s2602)
    appel(s2602, date(2026, 3, 9), {i["KONE"]: "present"})
    p = participants(ref.reimposer(contenu(s2602, ZOLA={"present": False}), s2602))
    assert p["ZOLA"]["present"] is False and "assiduite" not in p["ZOLA"]


def test_reimposer_complete_les_inscrits_manquants_avec_l_assiduite(s2602):
    i = ins(s2602)
    appel(s2602, date(2026, 3, 9), {i["KONE"]: "absent", i["ZOLA"]: "present"})
    p = participants(ref.reimposer({"sessionId": str(s2602.pk), "participants": []}, s2602))
    assert p["KONE"]["present"] is False and p["KONE"]["assiduite"]["jours"] == 1
    assert p["ZOLA"]["present"] is True


def test_reimposer_est_idempotent(s2602):
    i = ins(s2602)
    appel(s2602, date(2026, 3, 9), {i["KONE"]: "absent", i["ZOLA"]: "retard"})
    une = ref.reimposer(contenu(s2602), s2602)
    assert ref.reimposer(une, s2602) == une
