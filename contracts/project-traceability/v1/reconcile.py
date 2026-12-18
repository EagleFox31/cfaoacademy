"""Plan issue reconciliation without writes; caller supplies paginated issue snapshots."""
import re

MARKER = re.compile(r"<!-- traceability:([A-Za-z0-9_.-]+) -->")

def plan(catalog, issues):
    existing = {}
    for issue in issues:
        if issue.get("pull_request"):
            continue
        keys = MARKER.findall(issue.get("body") or "")
        if len(keys) > 1:
            raise ValueError("Multiple markers in one issue")
        for key in keys:
            if key in existing:
                raise ValueError(f"Duplicate issue marker: {key}")
            existing[key] = issue
    result = []
    for feature in catalog["features"]:
        key = feature["id"]
        if key in existing:
            result.append({"action": "retain", "feature": key,
                           "number": existing[key]["number"]})
        else:
            result.append({"action": "review_missing", "feature": key,
                           "title": key, "body": feature["description"] +
                           f"\n\n<!-- traceability:{key} -->"})
    return result
