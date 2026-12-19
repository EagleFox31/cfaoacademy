"""Inventory test results by module; no automatic functional qualification."""
import argparse
import json
from pathlib import Path
from qualification import outcomes

def inventory(root):
    reports = []
    for path in sorted(root.rglob("*.xml")):
        tests = outcomes(path.read_text(encoding="utf-8"))
        reports.append({"report": path.relative_to(root).as_posix(),
                        "tests": [{"id": key, "result": value} for key, value in sorted(tests.items())]})
    return {"version": 1, "reports": reports}

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    args = parser.parse_args()
    print(json.dumps(inventory(args.directory), ensure_ascii=False, indent=2))
