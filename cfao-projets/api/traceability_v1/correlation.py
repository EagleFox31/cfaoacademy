"""Read-only correlation of explicit references across issues, PRs and commits."""
import re
from collections import defaultdict

FEATURE = re.compile(r"(?<![\w-])ACADEMY-(?:\d{2}|T)-\d+(?:\.\d+)?(?![\w.-])")
ISSUE = re.compile(r"(?im)\b(?:refs?|closes?|fix(?:es)?|resolves?)\s*:?\s*#(\d+)\b")
MARKER = re.compile(r"<!-- traceability:([A-Za-z0-9_.-]+) -->")

def correlate(catalog, issues, pulls, commits):
    known = {f["id"] for f in catalog["features"]}
    index = defaultdict(set)
    rows = []
    def refs(text):
        return set(FEATURE.findall(text)) & known
    for issue in issues:
        if issue.get("pull_request"):
            continue
        body = issue.get("body") or ""
        keys = refs((issue.get("title") or "") + "\n" + body)
        index[issue["number"]].update(keys)
        rows.append({"kind": "issue", "id": issue["number"], "features": sorted(keys),
                     "canonical": sorted(set(MARKER.findall(body)) & known)})
    for kind, records in (("pull_request", pulls), ("commit", commits)):
        for record in records:
            text = "\n".join(record.get(k) or "" for k in ("title", "body", "message"))
            keys = refs(text)
            # Legacy references are only candidates: a title prefix is not an approval.
            legacy = re.match(r"^(?:feat/|fix/)?((?:\d{2}|T)-\d+(?:\.\d+)?)(?=[:\s/-])", record.get("title") or record.get("message") or "", re.I)
            candidates = sorted({"ACADEMY-" + legacy.group(1).upper()} & known) if legacy else []
            linked = sorted({int(n) for n in ISSUE.findall(text)})
            for n in linked:
                keys.update(index.get(n, set()))
            rows.append({"kind": kind, "id": record["sha"] if kind == "commit" else record["number"],
                         "features": sorted(keys), "legacy_candidates": candidates, "linked_issues": linked})
    return rows

def missing_plan(catalog, rows):
    covered = {key for row in rows if row["kind"] == "issue" for key in row["features"]}
    return [{"feature": f["id"], "action": "retain_existing" if f["id"] in covered else "review_missing"}
            for f in catalog["features"]]
