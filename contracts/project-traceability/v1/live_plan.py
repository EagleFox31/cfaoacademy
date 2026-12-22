"""Read-only live reconciliation; no issue or project mutations."""
import argparse
import json
from pathlib import Path
from catalog import ROOT, extract
from history import snapshot
from reconcile import plan
from projects import membership, plan_membership

def build(repository, project_id=None):
    here = Path(__file__).parent
    catalog = extract((ROOT / "backlog.md").read_text(encoding="utf-8"),
                      module_map=json.loads((here / "module-map.json").read_text(encoding="utf-8")))
    issues = snapshot(repository, "issues")
    issue_plan = plan(catalog, issues)
    result = {"version": 1, "repository": repository, "mode": "read_only",
              "issue_plan": issue_plan, "project_plan": None}
    if project_id:
        result["project_plan"] = plan_membership(repository, issue_plan, membership(project_id))
    return result

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--repository", required=True)
    parser.add_argument("--project-id")
    args = parser.parse_args()
    print(json.dumps(build(args.repository, args.project_id), ensure_ascii=False))
