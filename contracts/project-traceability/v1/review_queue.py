"""Build a deterministic review queue from a pinned source inventory."""
import json
from pathlib import Path

def review_queue(inventory):
    rows = []
    for module in inventory["modules"]:
        if module["truncated"]:
            raise ValueError("Incomplete tree: " + module["module"])
        for entry in module["entries"]:
            if entry["kind"] not in {"route_candidate", "model_candidate", "screen_candidate", "test_candidate", "deployment_candidate"}:
                continue
            rows.append({"module": module["module"], "source_ref": module["source_ref"],
                         "path": entry["path"], "sha": entry["sha"], "kind": entry["kind"],
                         "story_ids": [], "qualification": "unknown", "availability": "unknown"})
    return sorted(rows, key=lambda row: (row["module"], row["path"]))

if __name__ == "__main__":
    source = Path(__file__).with_name("source-tree-inventory.json")
    print(json.dumps(review_queue(json.loads(source.read_text(encoding="utf-8"))), ensure_ascii=False, indent=2))
