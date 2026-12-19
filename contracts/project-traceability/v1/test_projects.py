import unittest
from projects import membership, plan_membership
from history import candidates

class ProjectsTests(unittest.TestCase):
    def test_pagination(self):
        def request(query, variables):
            second = variables["cursor"] is not None
            n = 2 if second else 1
            return {"node":{"id":"P","items":{"nodes":[{"id":str(n),"content":{"number":n,"repository":{"nameWithOwner":"Owner/Repo"}}}],"pageInfo":{"hasNextPage":not second,"endCursor":"next"}}}}
        members = membership("P", request)
        self.assertEqual(len(members), 2)
        self.assertEqual(plan_membership("owner/repo",[{"action":"retain","number":2},{"action":"retain","number":3}],members),[{"number":2,"action":"retain"},{"number":3,"action":"propose_add"}])

    def test_history(self):
        catalog = {"features":[{"id":"ACADEMY-16-17"}]}
        records = [{"number":1,"title":"ACADEMY-16-17"},{"number":2,"title":"ACADEMY-16-170"}]
        self.assertEqual([x["number"] for x in candidates(catalog,records)],[1])
