"""Compatibility entry point to the shared traceability engine."""
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "cfao-projets" / "api"))
from traceability_v1.catalog import extract, HEADING, STORY
import argparse
import json

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--backlog", type=Path, default=ROOT / "backlog.md")
    parser.add_argument("--prefix", default="ACADEMY")
    args = parser.parse_args()
    print(json.dumps(extract(args.backlog.read_text(encoding="utf-8"), args.prefix, json.loads((Path(__file__).parent / "module-map.json").read_text(encoding="utf-8"))),
                     ensure_ascii=False, indent=2))
