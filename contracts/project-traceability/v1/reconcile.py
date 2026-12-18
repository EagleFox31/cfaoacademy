"""Plan issue reconciliation without writes; support many-to-many links."""
import re
from collections import defaultdict

MARKER = re.compile(r"<!-- traceability:([A-Za-z0-9_.-]+) -->")

def plan(catalog, issues):
    existing = defaultdict(set)
    seen = set()
    for issue in issues:
        if issue.get("pull_request"):
            continue
        number = issue["number"]
        if number in seen:
            raise ValueError("Duplicate issue record")
        seen.add(number)
        body = issue.get("body") or ""
        text = (issue.get("title") or "") + "\n" + body
        for feature in catalog["features"]:
            key = feature["id"]
            if re.search(r"(?<![\w-])" + re.escape(key) + r"(?![\w.-])", text):
                existing[key].add(number)
    result = []
    for feature in catalog["features"]:
        key = feature["id"]
        if existing[key]:
            result.extend({"action": "retain", "feature": key, "number": n} for n in sorted(existing[key]))
        else:
            result.append({"action": "review_missing", "feature": key,
                           "title": key, "body": feature["description"] +
                           f"\n\n<!-- traceability:{key} -->"})
    return result
