"""Conservative functional coverage: candidates are never delivery evidence."""
import json
from pathlib import Path
from catalog import extract, ROOT
from review_queue import review_queue

def coverage(catalog, inventory, discoveries):
    stories = {f["id"]: dict(f, candidate_capabilities=[], source_candidates=[], qualification="unknown", availability="unknown") for f in catalog["features"]}
    unmatched = []
    by_module = {}
    for row in review_queue(inventory):
        by_module.setdefault(row["module"], []).append(row)
    for feature in discoveries["features"]:
        ids = feature["candidate_story_ids"]
        if not ids:
            unmatched.append(feature)
        for key in ids:
            if key not in stories:
                raise ValueError("Unknown story: " + key)
            stories[key]["candidate_capabilities"].append(feature)
    for story in stories.values():
        for module in story.get("modules", []):
            story["source_candidates"].extend({"module": module, "path": row["path"], "sha": row["sha"], "kind": row["kind"], "association": "module_only"} for row in by_module.get(module, []))
    return {"version": 1, "stories": list(stories.values()), "unmatched_capabilities": unmatched,
            "summary": {"stories": len(stories), "with_capability_candidates": sum(bool(s["candidate_capabilities"]) for s in stories.values()), "unmatched": len(unmatched)}}

if __name__ == "__main__":
    here = Path(__file__).parent
    def load(name):
        return json.loads((here / name).read_text(encoding="utf-8"))
    catalog = extract((ROOT / "backlog.md").read_text(encoding="utf-8"), module_map=load("module-map.json"))
    print(json.dumps(coverage(catalog, load("source-tree-inventory.json"), load("advanced-branch-inventory.json")), ensure_ascii=False))
