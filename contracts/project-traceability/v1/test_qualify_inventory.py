import unittest
from qualify_inventory import qualify


class QualificationInventoryTest(unittest.TestCase):
    def test_only_exact_report_and_successful_job(self):
        inv = {"version": 1, "repository": "org/repo", "revision": "a"*40, "run_id": 1, "run_attempt": 1,
               "jobs": {"projets": "success"}, "reports": [
                   {"report": "correct.xml", "status": "parsed", "tests": [{"id": "test", "result": "passed"}]},
                   {"report": "other.xml", "status": "parsed", "tests": [{"id": "test", "result": "failed"}]}]}
        catalog = {"features": [{"id": "A"}]}
        mapping = {"version": 1, "criteria": [{"feature": "A", "id": "c", "report": "correct.xml",
                                              "job": "projets", "tests": ["test"]}]}
        self.assertEqual(qualify(inv, mapping, catalog)["criteria"][0]["result"], "passed")
        inv["jobs"]["projets"] = "skipped"
        self.assertEqual(qualify(inv, mapping, catalog)["criteria"][0]["result"], "pending")
        inv["jobs"]["projets"] = "success"
        inv["reports"][0]["tests"][0]["result"] = "failed"
        self.assertEqual(qualify(inv, mapping, catalog)["criteria"][0]["result"], "failed")
        inv["reports"].pop(0)
        self.assertEqual(qualify(inv, mapping, catalog)["criteria"][0]["result"], "pending")
