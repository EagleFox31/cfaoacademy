import unittest
from qualification import outcomes, criteria_results

class QualificationTests(unittest.TestCase):
    def test_missing_and_skipped_never_pass(self):
        tests = outcomes('<testsuite><testcase classname="a" name="ok"/><testcase classname="a" name="skip"><skipped/></testcase><testcase classname="a" name="bad"><failure/></testcase></testsuite>')
        mapping = [{"feature":"F","id":str(i),"tests":[key]} for i,key in enumerate(["a::ok","a::skip","a::bad","a::missing"])]
        self.assertEqual([x["result"] for x in criteria_results(mapping,tests)],["passed","pending","failed","pending"])
    def test_duplicate(self):
        with self.assertRaises(ValueError):
            outcomes('<testsuite><testcase name="x"/><testcase name="x"/></testsuite>')
