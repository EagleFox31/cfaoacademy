"""Translate explicit criterion-to-test mappings and JUnit results into evidence."""
import xml.etree.ElementTree as ET

def outcomes(xml):
    result = {}
    root = ET.fromstring(xml)
    if root.tag not in {"testsuite", "testsuites"}:
        raise ValueError("Not a JUnit report")
    for case in root.iter("testcase"):
        key = case.get("classname", "") + "::" + case.get("name", "")
        state = "failed" if case.find("failure") is not None or case.find("error") is not None else "pending" if case.find("skipped") is not None else "passed"
        if key in result:
            raise ValueError("Ambiguous test identifier: " + key)
        result[key] = state
    return result

def criteria_results(mapping, tests):
    result = []
    for entry in mapping:
        required = entry["tests"]
        if not required:
            raise ValueError("Criterion has no mapped tests")
        states = [tests.get(test, "pending") for test in required]
        state = "failed" if "failed" in states else "pending" if "pending" in states else "passed"
        result.append({"feature":entry["feature"], "id":entry["id"], "result":state})
    return result
