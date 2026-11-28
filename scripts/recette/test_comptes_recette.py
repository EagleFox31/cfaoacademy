"""Tests du paquet de comptes de recette (stdlib).

    python -m unittest scripts/recette/test_comptes_recette.py           # garde-fous seuls
    CFAO_RECETTE_IT=1 python -m unittest scripts/recette/test_comptes_recette.py  # + recette 8088
"""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import comptes_recette as cr  # noqa: E402

TEST = "preuve.test-auto@cfao.test"


class GardeFou(unittest.TestCase):
    def test_recette_acceptee(self):
        cr.verifier_cible(projet="cfao-recette")

    def test_autres_cibles_refusees(self):
        for kw in ({"conteneur": "cfaoacademy-keycloak-1"}, {"conteneur": "keycloak"},
                   {"realm": "master"}, {"realm": "needs"},
                   {"url": "https://academy.cfao.com"}, {"url": "http://192.168.10.155:8088"},
                   {"projet": "cfao-prod"}, {"projet": ""}):
            with self.subTest(kw=kw), self.assertRaises(cr.Refus):
                cr.verifier_cible(**kw)

    def test_core_recette_seul(self):
        cr.verifier_core(projet="cfaoacademy")
        for kw in ({"conteneur": "cfao-core-1"}, {"projet": "cfao-prod"}, {"projet": ""}):
            with self.subTest(kw=kw), self.assertRaises(cr.Refus):
                cr.verifier_core(**kw)

    def test_comptes_hors_domaine_ou_non_declares_refuses(self):
        declares = cr.lire_declaration()
        with self.assertRaises(cr.Refus):
            cr.verifier_compte("jennifer.akaa@cfao.com", declares)
        with self.assertRaises(cr.Refus):
            cr.verifier_compte("inconnu@cfao.test", declares)
        cr.verifier_compte("preuve.coordinateur@cfao.test", declares)

    def test_declaration_sans_secret(self):
        texte = cr.DECLARATION.read_text(encoding="utf-8").lower()
        self.assertNotIn("mot_de_passe", texte)
        self.assertNotIn("password", texte)
        for c in cr.lire_declaration().values():
            self.assertTrue(c["identifiant"].endswith("@cfao.test"))
            self.assertEqual(set(c), {"identifiant", "role", "filiale"})

    def test_fichier_secrets_aller_retour_et_oubli(self):
        with tempfile.TemporaryDirectory() as d:
            os.environ["CFAO_RECETTE_SECRETS"] = str(Path(d) / "s.json")
            try:
                cr.ecrire_secrets({"a@cfao.test": {"mot_de_passe": "x"}})
                self.assertEqual(cr.lire_secrets()["a@cfao.test"]["mot_de_passe"], "x")
                cr.oublier("a@cfao.test")
                self.assertEqual(cr.lire_secrets(), {})
            finally:
                del os.environ["CFAO_RECETTE_SECRETS"]


@unittest.skipUnless(os.environ.get("CFAO_RECETTE_IT") == "1", "recette 8088 requise")
class RecetteReelle(unittest.TestCase):
    """Compte jetable propre aux tests ; toujours supprimé à la fin."""

    def setUp(self):
        self.d = tempfile.TemporaryDirectory()
        self.decl = Path(self.d.name) / "decl.json"
        self.decl.write_text(json.dumps({"comptes": [
            {"identifiant": TEST, "role": "learner", "filiale": "groupe"}]}), encoding="utf-8")
        os.environ["CFAO_RECETTE_SECRETS"] = str(Path(self.d.name) / "s.json")
        self.compte = cr.lire_declaration(self.decl)[TEST]
        cr.connecter()

    def tearDown(self):
        cr.supprimer(self.compte)
        del os.environ["CFAO_RECETTE_SECRETS"]
        self.d.cleanup()

    def _etat(self):
        rc, out = cr._kc(f"{cr.KCADM} get users -r cfao -q username={TEST} -q exact=true --fields id,enabled")
        return json.loads(out[out.index("["):])

    def _affectations(self):
        code = ("from identity.models import RoleAssignment as R\n"
                f"print('AFFECTATION', ','.join(f'{{a.role}}@{{a.scope_unit.code}}:{{a.active}}' "
                f"for a in R.objects.filter(user__email='{TEST}')) or '-')")
        return cr._core(code)

    def test_affectation_core_creee_idempotente_retiree(self):
        cr.activer(self.compte)
        self.assertEqual(self._affectations(), "learner@groupe:True")
        cr.activer(self.compte)                               # 2e passage : pas de doublon
        self.assertEqual(self._affectations(), "learner@groupe:True")
        cr.supprimer(self.compte)
        self.assertEqual(self._affectations(), "-")           # rien ne reste dans le core

    def test_creer_idempotent_activer_supprimer(self):
        uid = cr.creer(self.compte)
        self.assertEqual(cr.creer(self.compte), uid)          # 2e passage : même compte
        self.assertEqual(len(self._etat()), 1)
        self.assertFalse(self._etat()[0]["enabled"])          # créé désactivé
        cr.activer(self.compte)
        self.assertTrue(self._etat()[0]["enabled"])
        self.assertIn(TEST, cr.lire_secrets())
        premier = cr.lire_secrets()[TEST]["mot_de_passe"]
        cr.activer(self.compte)
        self.assertNotEqual(cr.lire_secrets()[TEST]["mot_de_passe"], premier)  # nouveau à chaque fois
        cr.desactiver(self.compte)
        self.assertFalse(self._etat()[0]["enabled"])
        self.assertNotIn(TEST, cr.lire_secrets())
        cr.supprimer(self.compte)
        self.assertEqual(self._etat(), [])                    # rien ne reste
        self.assertEqual(cr.lire_secrets(), {})


if __name__ == "__main__":
    unittest.main()
