import copy
import unittest
from observation import project


class ObservationTest(unittest.TestCase):
    def setUp(self):
        self.catalog = {"features": [{"id": "ACADEMY-15-1"}, {"id": "ACADEMY-15-2"}]}
        self.snapshot = {"version": 1, "repository": "owner/repo", "observed_at": "2026-12-21T10:00:00Z",
                         "coverage": {"issues": "complete", "pulls": "complete", "commits": "partial"},
                         "issues": [{"number": 5, "state": "open", "body": "<!-- traceability:ACADEMY-15-1 -->"}],
                         "pulls": [{"number": 6, "state": "open", "body": "Refs #5"},
                                   {"number": 7, "state": "closed", "merged_at": "2026-12-21", "body": "ACADEMY-15-2"}],
                         "commits": [{"sha": "a"*40, "message": "ACADEMY-15-2"}]}

    def test_open_canonical_link_is_work_not_delivery(self):
        result = project(self.catalog, self.snapshot, "owner/repo")
        self.assertEqual(result, project(self.catalog, self.snapshot, "owner/repo"))
        self.assertEqual([x["maturity"] for x in result["features"]],
                         ["en_cours_de_realisation", "etat_a_confirmer"])
        self.assertNotIn("body", str(result))
        self.assertIn("merged", str(result))

    def test_noncanonical_candidate_does_not_promote(self):
        self.snapshot["issues"][0]["body"] = "ACADEMY-15-1"
        self.assertEqual(project(self.catalog, self.snapshot, "owner/repo")["features"][0]["maturity"],
                         "etat_a_confirmer")

    def test_reject_cross_repository_duplicate_or_incomplete(self):
        for mutate in (lambda x: x.update(repository="other/repo"),
                       lambda x: x["issues"].append(x["issues"][0]),
                       lambda x: x["pulls"].append({"number": 5}),
                       lambda x: x["issues"].append({"number": []}),
                       lambda x: x.update(commits={}),
                       lambda x: x["coverage"].update(pulls="partial")):
            snapshot = copy.deepcopy(self.snapshot)
            mutate(snapshot)
            with self.assertRaises(ValueError):
                project(self.catalog, snapshot, "owner/repo")
