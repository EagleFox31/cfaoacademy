"""Guard the shared Project automation integration; no network needed."""
import json
import unittest
from pathlib import Path
import yaml

ROOT = Path(__file__).resolve().parents[3]
PIN = "0a855b140187fbfa1e22e5beb8f9b088e8bf413d"
SOURCE = "EagleFox31/appfactory-project-automation/.github/workflows/reusable-project-automation.yml@"


class ProjectAutomationTests(unittest.TestCase):
    def read(self, filename):
        return yaml.safe_load((ROOT / ".github/workflows" / filename).read_text(encoding="utf-8"))

    def assert_shared(self, job):
        self.assertEqual(job["uses"], SOURCE + PIN)
        self.assertEqual(job["with"]["appfactory_ref"], PIN)
        self.assertEqual(job["with"]["authentication"], "broker-user")
        self.assertEqual(job["with"]["config_path"], ".github/project-config.json")
        self.assertEqual(job["permissions"]["id-token"], "write")
        self.assertEqual(job["permissions"]["issues"], "read")
        self.assertNotIn("secrets", job)
        self.assertIn("vars.CFAO_PROJECT_AUTOMATION_ENABLED == 'true'", job["if"])
        self.assertIn("github.actor == github.repository_owner", job["if"])
        self.assertIn("github.event.repository.default_branch", job["if"])

    def test_lifecycle_and_manual_gate(self):
        wf = self.read("project-automation.yml")
        events = wf[True]  # PyYAML YAML 1.1 treats the key 'on' as true.
        self.assertIn("pull_request_target", events)
        self.assertNotIn("pull_request", events)
        self.assertFalse(events["workflow_dispatch"]["inputs"]["reconcile"]["default"])
        job = wf["jobs"]["sync-project"]
        self.assert_shared(job)
        self.assertIn("inputs.reconcile", job["if"])
        self.assertNotIn("steps", job)

    def test_batch_explicit_sync(self):
        wf = self.read("project-traceability-apply.yml")
        self.assertEqual(wf["permissions"]["issues"], "read")
        self.assertEqual(wf["jobs"]["apply"]["permissions"]["issues"], "write")
        job = wf["jobs"]["sync-project"]
        self.assert_shared(job)
        self.assertEqual(job["needs"], "apply")
        self.assertNotIn("issue_number", job["with"])

    def test_board_is_technical_only(self):
        config = json.loads((ROOT / ".github/project-config.json").read_text(encoding="utf-8"))
        self.assertEqual(config["project"]["template"], "appfactory-product")
        self.assertTrue(config["project"]["importOpenIssues"])
        self.assertNotIn("statusTransitions", config)
        self.assertNotIn("fields", config)

    def test_database_specific_reports_are_preserved(self):
        jobs = self.read("ci.yml")["jobs"]
        for name in ("needs", "planning"):
            runs = [step.get("run", "") for step in jobs[name]["steps"]]
            self.assertIn("pytest -q --junitxml=traceability-junit.xml", runs)
            self.assertTrue(any("--ds=config.settings.test_pg" in run and
                                "--junitxml=traceability-junit-pg.xml" in run for run in runs))
            uploads = [step["with"]["path"] for step in jobs[name]["steps"]
                       if step.get("uses") == "actions/upload-artifact@v4"]
            self.assertTrue(any("traceability-junit-pg.xml" in paths for paths in uploads))
        self.assertTrue({"needs", "planning", "supervision"} <= set(jobs["traceability-inventory"]["needs"]))
