"""Qualify explicit subcriteria, never an entire story from an inventory."""
import argparse
import json
from pathlib import Path

from catalog import extract, ROOT
from qualification import criteria_results


def qualify(inventory, mapping, catalog):
    if inventory["version"] != 1 or mapping["version"] != 1:
        raise ValueError("Unsupported version")
    known = {f["id"] for f in catalog["features"]}
    reports = {}
    for report in inventory["reports"]:
        path = report["report"]
        if path in reports:
            raise ValueError("Duplicate report")
        reports[path] = report
    results, seen = [], set()
    for entry in mapping["criteria"]:
        key = (entry["feature"], entry["id"])
        if key in seen or key[0] not in known:
            raise ValueError("Unknown or duplicate criterion")
        seen.add(key)
        report = reports.get(entry["report"], {})
        tests = {}
        if report.get("status") == "parsed":
            for test in report["tests"]:
                if test["id"] in tests:
                    raise ValueError("Duplicate test")
                tests[test["id"]] = test["result"]
        # A job that did not complete successfully cannot provide a passing
        # criterion. Explicit failure remains visible; missing/skipped is pending.
        if inventory["jobs"].get(entry["job"]) != "success":
            tests = {k: "failed" for k, v in tests.items() if v == "failed"}
        results.extend(criteria_results([entry], tests))
    return {k: inventory[k] for k in ("version", "repository", "revision", "run_id", "run_attempt")} | {
        "criteria": results, "scope": "mapped_subcriteria_only"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("inventory", type=Path)
    args = parser.parse_args()
    here = Path(__file__).parent
    print(json.dumps(qualify(json.loads(args.inventory.read_text()),
        json.loads((here / "qualification-map.json").read_text()),
        extract((ROOT / "backlog.md").read_text(encoding="utf-8"))), ensure_ascii=False))
