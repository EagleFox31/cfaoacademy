import unittest
from delivery import observation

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
