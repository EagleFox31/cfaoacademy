import unittest
from correlation import correlate, missing_plan

class CorrelationTests(unittest.TestCase):
    def test_many_to_many_and_inheritance(self):
        catalog = {"features": [{"id": x} for x in ("ACADEMY-05-5", "ACADEMY-16-17", "ACADEMY-16-18")]}
        issues = [{"number": 1, "body": "ACADEMY-05-5 ACADEMY-16-17"}, {"number": 2, "body": "ACADEMY-05-5"}]
        rows = correlate(catalog, issues, [{"number": 3, "body": "Closes #1"}], [{"sha": "abc", "message": "Refs: #2"}])
        self.assertEqual(rows[2]["features"], ["ACADEMY-05-5", "ACADEMY-16-17"])
        self.assertEqual(rows[3]["features"], ["ACADEMY-05-5"])
        self.assertEqual(missing_plan(catalog, rows)[2]["action"], "review_missing")
