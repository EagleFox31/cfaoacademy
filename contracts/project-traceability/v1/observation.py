"""Compatibility entry point to the shared traceability engine."""
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "cfao-projets" / "api"))
from traceability_v1.observation import project
import argparse
import json
from catalog import extract

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--repository", required=True)
    parser.add_argument("--snapshot", type=Path, help="Read internal JSON, or stdin if omitted")
    args = parser.parse_args()
    snapshot = json.loads(args.snapshot.read_text(encoding="utf-8") if args.snapshot else sys.stdin.read())
    here = Path(__file__).parent
    catalog = extract((ROOT / "backlog.md").read_text(encoding="utf-8"),
                      module_map=json.loads((here / "module-map.json").read_text(encoding="utf-8")))
    print(json.dumps(project(catalog, snapshot, args.repository), ensure_ascii=False))
