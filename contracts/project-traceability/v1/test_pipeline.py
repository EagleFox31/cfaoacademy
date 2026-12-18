import unittest
from emit import emit
from reconcile import plan
from jsonschema import ValidationError

class PipelineTests(unittest.TestCase):
    def test_evidence(self):
        payload = dict(type="deployment.completed", source="github",
                       occurred_at="2026-01-01T00:00:00Z", repository="owner/repo",
                       revision="a"*40, features=["F-1"], result="passed",
                       environment="production")
        self.assertEqual(emit(payload), emit(payload))
        del payload["environment"]
        with self.assertRaises(ValidationError):
            emit(payload)

    def test_reconcile(self):
        catalog = {"features": [{"id":"F-1","description":"Example"}]}
        self.assertEqual(plan(catalog, [])[0]["action"], "review_missing")
        issues = [{"number":1,"body":"<!-- traceability:F-1 -->"}]
        self.assertEqual(plan(catalog, issues)[0]["action"], "retain")
        with self.assertRaises(ValueError):
            plan(catalog, issues * 2)
