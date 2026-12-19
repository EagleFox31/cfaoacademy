import unittest
from apply_issues import apply

class ApplyTests(unittest.TestCase):
    def test_retry_retains_existing(self):
        created = []
        def planner(repo):
            return {"issue_plan": [{"feature": "F", "action": "retain" if created else "review_missing", "title": "F", "body": "F"}]}
        def writer(repo, item):
            created.append(item)
            return 1
        self.assertEqual(apply("owner/repo", ["F"], planner=planner, writer=writer)[0]["action"], "created")
        self.assertEqual(apply("owner/repo", ["F"], planner=planner, writer=writer)[0]["action"], "retained")
        self.assertEqual(len(created), 1)
    def test_batch_limit(self):
        with self.assertRaises(ValueError):
            apply("owner/repo", ["A", "B"], limit=1)
