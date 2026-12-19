"""Bounded issue creation, with live reconciliation before every write."""
import argparse
import json
import subprocess
from live_plan import build

def create(repository, item):
    response = subprocess.run(["gh", "api", "--method", "POST",
        f"repos/{repository}/issues", "--input", "-"],
        input=json.dumps({"title": item["title"], "body": item["body"]}),
        text=True, capture_output=True, check=True)
    return json.loads(response.stdout)["number"]

def apply(repository, approved_ids, limit=10, planner=build, writer=create):
    if not 1 <= limit <= 25:
        raise ValueError("Batch limit must be between 1 and 25")
    approved = sorted(set(approved_ids))
    if len(approved) > limit:
        raise ValueError("Approved batch exceeds limit")
    results = []
    for key in approved:
        rows = [r for r in planner(repository)["issue_plan"] if r["feature"] == key]
        if not rows:
            raise ValueError("Unknown feature: " + key)
        if any(r["action"] == "retain" for r in rows):
            results.append({"feature": key, "action": "retained"})
            continue
        if len(rows) != 1 or rows[0]["action"] != "review_missing":
            raise ValueError("Ambiguous plan: " + key)
        results.append({"feature": key, "action": "created", "number": writer(repository, rows[0])})
    return results

def select_batch(plan, limit=10):
    if not 1 <= limit <= 25:
        raise ValueError("Invalid batch limit")
    return sorted({row["feature"] for row in plan["issue_plan"] if row["action"] == "review_missing"})[:limit]

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--repository", required=True)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--feature", action="append")
    group.add_argument("--auto", action="store_true")
    parser.add_argument("--limit", type=int, default=10)
    parser.add_argument("--apply", action="store_true", required=True)
    args = parser.parse_args()
    ids = select_batch(build(args.repository), args.limit) if args.auto else args.feature
    print(json.dumps(apply(args.repository, ids, limit=args.limit)))
