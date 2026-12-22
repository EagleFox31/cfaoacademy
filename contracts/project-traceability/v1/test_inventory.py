import tempfile
import unittest
from pathlib import Path
from inventory import inventory
from qualification import criteria_results


class InventoryTests(unittest.TestCase):
    def test_mixed_reports_fail_closed_independently(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            samples = {
                "a-valid.xml": '<testsuite><testcase classname="a" name="ok"/></testsuite>',
                "b-empty.xml": "",
                "c-malformed.xml": "<testsuite>",
                "d-no-tests.xml": "<testsuites/>",
                "e-ambiguous.xml": '<testsuite><testcase name="x"/><testcase name="x"/></testsuite>',
                "f-unrelated.xml": "<html/>",
                "g-invalid-encoding.xml": b"\xff",
            }
            for name, value in samples.items():
                (root / name).write_bytes(value.encode() if isinstance(value, str) else value)
            result = inventory(root)
            self.assertEqual(result, inventory(root))
            reports = result["reports"]
            self.assertEqual([r["status"] for r in reports],
                             ["parsed", "empty", "invalid", "no_tests", "invalid", "invalid", "invalid"])
            self.assertEqual(reports[0]["tests"], [{"id": "a::ok", "result": "passed"}])
            self.assertTrue(all(not r["tests"] for r in reports[1:]))
            mapping = [{"feature": "F", "id": "C", "tests": ["::x"]}]
            self.assertEqual(criteria_results(mapping, {})[0]["result"], "pending")

    def test_no_reports(self):
        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(inventory(Path(tmp)), {"version": 1, "reports": []})
