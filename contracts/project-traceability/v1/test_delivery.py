import unittest
from datetime import datetime, timezone
from delivery import observation, latest_deployment, latest_status

class DeliveryTests(unittest.TestCase):
    def test_success_is_not_availability(self):
        payload = {"repository":{"full_name":"owner/repo"},
                   "deployment":{"id":1,"sha":"a"*40,"environment":"production"},
                   "deployment_status":{"id":2,"state":"success","created_at":"2026-01-01T00:00:00Z"}}
        result = observation(payload)
        self.assertEqual(result["availability"],"unverified")
        self.assertEqual(result["revision"],"a"*40)
        payload["deployment_status"]["state"] = "inactive"
        self.assertEqual(observation(payload)["state"],"inactive")
        payload["deployment_status"]["state"] = "unknown"
        with self.assertRaises(ValueError):
            observation(payload)

    def test_most_recent_created_and_last_status_without_order_assumptions(self):
        now = datetime(2026, 1, 2, tzinfo=timezone.utc)
        a = {"id":1,"sha":"a"*40,"environment":"recette","created_at":"2026-01-01T00:00:00Z"}
        b = {**a, "id":2, "sha":"b"*40, "created_at":"2026-01-01T01:00:00Z"}
        self.assertEqual(latest_deployment([b, a], "recette", now), b)
        initial = {"id":1,"state":"success","created_at":"2026-01-01T01:00:00Z"}
        inactive = {"id":2,"state":"inactive","created_at":"2026-01-01T02:00:00Z"}
        self.assertEqual(latest_status([inactive, initial], b, now), inactive)
        with self.assertRaises(ValueError):
            latest_deployment([a, {**b, "environment":"production"}], "recette", now)
        with self.assertRaises(ValueError):
            latest_status([initial, {**inactive, "created_at":"2026-01-03T00:00:00Z"}], b, now)
        with self.assertRaises(ValueError):
            latest_status([initial, initial], b, now)
