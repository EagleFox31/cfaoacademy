import unittest
from coverage import coverage

class CoverageTests(unittest.TestCase):
    def test_candidates_never_promote_maturity(self):
        catalog = {"features": [{"id": "ACADEMY-05-5", "modules": ["planning"]}]}
        inventory = {"modules": [{"module": "planning", "source_ref": "branch", "truncated": False, "entries": [{"path": "urls.py", "sha": "abc", "kind": "route_candidate"}]}]}
        discoveries = {"features": [{"candidate_story_ids": ["ACADEMY-05-5"]}, {"candidate_story_ids": []}]}
        result = coverage(catalog, inventory, discoveries)
        self.assertEqual(result["summary"], {"stories": 1, "with_capability_candidates": 1, "unmatched": 1})
        self.assertEqual(result["stories"][0]["availability"], "unknown")
        self.assertEqual(result["stories"][0]["source_candidates"][0]["association"], "module_only")
        discoveries["features"][0]["candidate_story_ids"] = ["invalid"]
        with self.assertRaises(ValueError):
            coverage(catalog, inventory, discoveries)
