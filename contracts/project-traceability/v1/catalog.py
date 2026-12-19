"""Deterministic read-only extraction of the Academy backlog."""
import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
HEADING = re.compile(r"^## (\d{2}) · (.+?)(?: — .*|$)")
STORY = re.compile(r"^\s*-\s+`((?:\d{2}|T)-\d+(?:\.\d+)?)`\s+(.+)$")

def extract(text, prefix="ACADEMY", module_map=None):
    apps, features, seen = [], [], set()
    app = None
    for line in text.splitlines():
        heading = HEADING.match(line)
        if heading:
            app = heading[1]
            apps.append({"id": app, "title": heading[2]})
        if line.startswith('## Stories transverses'):
            app = 'T'
            apps.append({'id': app, 'title': 'Transverse'})
        story = STORY.match(line)
        if not story:
            continue
        key, description = story.groups()
        if key in seen or key.split('-')[0] != app:
            raise ValueError(f"Duplicate or misplaced story: {key}")
        seen.add(key)
        features.append({"id": f"{prefix}-{key}", "application": app,
                         "description": description, "source": "backlog.md"})
    if not features:
        raise ValueError("No stories extracted")
    if module_map is not None:
        mapping = module_map["applications"]
        for item in apps:
            item["modules"] = mapping[item["id"]]
        for item in features:
            item["modules"] = mapping[item["application"]]
        return {"version": 1, "mapping_status": module_map["status"], "applications": apps, "features": features}
    return {"version": 1, "applications": apps, "features": features}

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--backlog", type=Path, default=ROOT / "backlog.md")
    parser.add_argument("--prefix", default="ACADEMY")
    args = parser.parse_args()
    print(json.dumps(extract(args.backlog.read_text(encoding="utf-8"), args.prefix, json.loads((Path(__file__).parent / "module-map.json").read_text(encoding="utf-8"))),
                     ensure_ascii=False, indent=2))
