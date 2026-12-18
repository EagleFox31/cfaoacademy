import unittest
from review_queue import review_queue

class ReviewQueueTests(unittest.TestCase):
    def test_unknown_is_not_available(self):
        data = {"modules": [{"module": "planning", "source_ref": "branch", "truncated": False,
                 "entries": [{"path": "urls.py", "sha": "abc", "kind": "route_candidate"}]}]}
        row = review_queue(data)[0]
        self.assertEqual(row["availability"], "unknown")
        self.assertEqual(row["story_ids"], [])
        data["modules"][0]["truncated"] = True
        with self.assertRaises(ValueError):
            review_queue(data)
