"""Inventory JUnit reports without treating missing evidence as qualification."""
import argparse
import json
import xml.etree.ElementTree as ET
from pathlib import Path
from qualification import outcomes


def inventory(root):
    reports = []
    for path in sorted(root.rglob("*.xml")):
        report = {"report": path.relative_to(root).as_posix(), "tests": []}
        try:
            xml = path.read_text(encoding="utf-8")
            if not xml.strip():
                report["status"] = "empty"
            else:
                tests = outcomes(xml)
                report["status"] = "parsed" if tests else "no_tests"
                report["tests"] = [{"id": key, "result": value}
                                   for key, value in sorted(tests.items())]
        except (ET.ParseError, UnicodeError, ValueError, OSError):
            # A broken report must not suppress valid reports from other jobs.
            # Do not expose XML payloads or infer a passed test from a job result.
            report["status"] = "invalid"
        reports.append(report)
    return {"version": 1, "reports": reports}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    args = parser.parse_args()
    print(json.dumps(inventory(args.directory), ensure_ascii=False, indent=2))
