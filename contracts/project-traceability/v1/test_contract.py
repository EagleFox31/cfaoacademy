import json
import unittest
from pathlib import Path
from jsonschema import Draft202012Validator, FormatChecker
from catalog import extract

HERE = Path(__file__).parent

class ContractTests(unittest.TestCase):
    def test_schema(self):
        schema = json.loads((HERE / "evidence.schema.json").read_text())
        Draft202012Validator.check_schema(schema)
        validator = Draft202012Validator(schema, format_checker=FormatChecker())
        event = dict(version=1, id="run-1", type="deployment.completed",
                     source="github", occurred_at="2026-01-01T00:00:00Z",
                     repository="owner/repo", revision="a"*40,
                     features=["ACADEMY-16-17"], result="passed",
                     environment="production")
        validator.validate(event)
        del event["environment"]
        self.assertFalse(validator.is_valid(event))

    def test_catalog(self):
        text = "## 04 · Formateur — epic\n- `04-5` Rapport\n  - `04-5.1` Test\n## Stories transverses\n- `T-1` SSO"
        result = extract(text)
        self.assertEqual([x["id"] for x in result["features"]],
                         ["ACADEMY-04-5", "ACADEMY-04-5.1", "ACADEMY-T-1"])
        self.assertEqual(result, extract(text))
        with self.assertRaises(ValueError):
            extract(text + "\n- `T-1` Duplicate")

if __name__ == "__main__":
    unittest.main()
