"""Administration des comptes rendus partages (D3, choix A) : l'administrateur
du referentiel voit la liste et l'historique resume, libere un verrou, sans
jamais lire le contenu."""
import pytest

from comptes_rendus.models import Brouillon, HistoriqueCompteRendu, Session, Verrou

from test_compte_rendu_partage_api import corps, cree, s, url  # noqa: F401  (fixtures)

LISTE = "/cr-donnees/administration/comptes-rendus"


def h_url(ident="cr1"):
    return f"{LISTE}/{ident}/historique"


def test_l_administrateur_voit_la_liste_sans_contenu(client, cree):
    r = client("adm").get(LISTE)
    assert r.status_code == 200
    (ligne,) = r.json()["comptesRendus"]
    assert ligne["ident"] == "cr1"
    assert ligne["session"]["numero"] == "S-2601"
    assert ligne["auteur"] == "Marie Fictive"
    assert "Marie Fictive" in ligne["formateurs"]
    assert ligne["verrou"]["libre"] is False and ligne["verrou"]["detenteurNom"] == "Marie Fictive"
    assert "Objectifs" not in r.content.decode()
    b = Brouillon.objects.get(ident="cr1")
    b.contenu = {**b.contenu, "textes": {"objectifs.objectifs": "Texte secret"}}
    b.save()
    assert "Texte secret" not in client("adm").get(LISTE).content.decode()
    assert not {"contenu", "textes", "participants"} & set(ligne)


def test_les_brouillons_a_un_seul_auteur_n_y_figurent_pas(client, cree):
    Brouillon.objects.create(owner="f-a", ident="solo", contenu={"textes": {}}, modifie_le="2099-01-01")
    assert [x["ident"] for x in client("adm").get(LISTE).json()["comptesRendus"]] == ["cr1"]


def test_les_verrouilles_d_abord_puis_les_plus_recents(client, cree):
    autre = Session.objects.get(numero="S-2603")
    Brouillon.objects.create(owner="f-b", ident="cr2", contenu={}, modifie_le="2099-01-01", session=autre)
    idents = [x["ident"] for x in client("adm").get(LISTE).json()["comptesRendus"]]
    assert idents == ["cr1", "cr2"]
    Verrou.objects.all().delete()
    idents = [x["ident"] for x in client("adm").get(LISTE).json()["comptesRendus"]]
    assert idents == ["cr2", "cr1"]


def test_historique_resume_sans_avant_ni_apres(client, s, cree):
    client("f-a").put(url("cr1"), corps(s, revision=cree["revision"],
                                        textes={"objectifs.objectifs": "Texte secret"}), format="json")
    r = client("adm").get(h_url())
    assert r.status_code == 200
    h = r.json()["historique"][0]
    assert set(h) == {"revision", "auteurNom", "le", "rubriques"}
    assert h["auteurNom"] == "Marie Fictive" and h["rubriques"]
    assert "secret" not in r.content.decode()


def test_deverrouiller_puis_l_historique_le_montre(client, cree):
    assert client("adm").delete(f"{url('cr1')}/verrou").json()["libre"] is True
    assert not Verrou.objects.exists()
    h = client("adm").get(h_url()).json()["historique"][0]
    assert h["rubriques"] == ["verrou"] and h["auteurNom"] == "Admin DEV1"
    assert client("adm").get(LISTE).json()["comptesRendus"][0]["verrou"]["libre"] is True


def test_deverrouiller_un_verrou_deja_libre_ne_refuse_pas(client, cree):
    client("f-a").delete(f"{url('cr1')}/verrou")
    r = client("adm").delete(f"{url('cr1')}/verrou")
    assert r.status_code == 200 and r.json()["libre"] is True
    assert not HistoriqueCompteRendu.objects.filter(auteur="adm").exists()


def test_le_superadmin_voit_aussi(client, cree):
    assert client("tech").get(LISTE).status_code == 200
    assert client("tech").get(h_url()).status_code == 200


@pytest.mark.parametrize("qui", ["f-a", "f-b", "f-c", "lect", "inconnu"])
def test_negatif_ni_formateur_ni_lecteur_ni_tiers_ne_supervisent(client, cree, qui):
    assert client(qui).get(LISTE).status_code == 403
    assert client(qui).get(h_url()).status_code == 403


def test_negatif_l_administrateur_ne_lit_ni_le_contenu_ni_l_historique_complet(client, cree):
    assert client("adm").get(url("cr1")).status_code in (403, 404)
    assert client("adm").get(f"{url('cr1')}/historique").status_code == 403
    assert client("adm").get(f"{url('cr1')}/verrou").status_code == 403


def test_negatif_l_administrateur_ne_prend_ni_n_ecrit(client, s, cree):
    client("f-a").delete(f"{url('cr1')}/verrou")
    assert client("adm").post(f"{url('cr1')}/verrou").status_code == 403
    assert client("adm").put(url("cr1"), corps(s, revision=cree["revision"]), format="json").status_code in (403, 423)


def test_historique_d_un_compte_rendu_inconnu(client, pdp_fidele):
    assert client("adm").get(h_url("absent")).status_code == 404


def test_negatif_un_non_administrateur_ne_devine_pas_l_existence(client, pdp_fidele):
    # 403 qu'il existe ou non : pas d'enumeration des identifiants.
    assert client("f-a").get(h_url("absent")).status_code == 403


def test_negatif_un_brouillon_a_un_seul_auteur_reste_hors_de_portee(client, cree):
    Brouillon.objects.create(owner="f-a", ident="solo", contenu={"textes": {"objectifs.objectifs": "Texte secret"}},
                             modifie_le="2099-01-01")
    assert client("adm").get(h_url("solo")).status_code == 404
    r = client("adm").delete(f"{url('solo')}/verrou")
    assert r.status_code in (403, 404) and "Texte secret" not in r.content.decode()


def test_l_historique_ne_nomme_ni_stagiaire_ni_photo(client, s, cree):
    client("f-a").put(url("cr1"), corps(s, revision=cree["revision"],
                                        textes={"fiche-stg-42.appreciation": "Bien", "objectifs.objectifs": "x"},
                                        legendes={"photo-9": "Atelier"}), format="json")
    texte = client("adm").get(h_url()).content.decode()
    assert "stg-42" not in texte and "photo-9" not in texte and "Bien" not in texte


def test_la_liste_ne_reprend_pas_le_formateur_saisi(client, cree):
    b = Brouillon.objects.get(ident="cr1")
    b.owner = "inconnu"
    b.contenu = {**b.contenu, "formateur": "Nom Saisi Secret"}
    b.save()
    b.session.animations.all().delete()
    (ligne,) = client("adm").get(LISTE).json()["comptesRendus"]
    assert ligne["auteur"] == "Auteur inconnu" and "Nom Saisi Secret" not in str(ligne)
