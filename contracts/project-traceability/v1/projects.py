"""Read-only Projects V2 discovery via the existing GitHub CLI."""
import json
import subprocess

QUERY = """query($id: ID!, $cursor: String) {
  node(id: $id) {
    ... on ProjectV2 {
      id title
      items(first: 100, after: $cursor) {
        nodes { id content { ... on Issue { id number repository { nameWithOwner } } } }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
}"""

def graphql(query, variables):
    response = subprocess.run(
        ["gh", "api", "graphql", "--input", "-"],
        input=json.dumps({"query": query, "variables": variables}),
        text=True, capture_output=True, check=True,
    )
    data = json.loads(response.stdout)
    if data.get("errors"):
        raise ValueError("GitHub GraphQL returned errors")
    return data["data"]

def membership(project_id, request=graphql):
    cursor, seen, members = None, set(), {}
    while True:
        project = request(QUERY, {"id": project_id, "cursor": cursor})["node"]
        if not project or project.get("id") != project_id:
            raise ValueError("Project not accessible")
        page = project["items"]
        for item in page["nodes"]:
            content = item.get("content") or {}
            if "repository" in content:
                key = (content["repository"]["nameWithOwner"].lower(), content["number"])
                if key in members:
                    raise ValueError("Duplicate project issue")
                members[key] = item["id"]
        info = page["pageInfo"]
        if not info["hasNextPage"]:
            return members
        cursor = info["endCursor"]
        if not cursor or cursor in seen:
            raise ValueError("Invalid pagination")
        seen.add(cursor)

def plan_membership(repository, issue_plan, members):
    numbers = sorted({item["number"] for item in issue_plan if item["action"] == "retain"})
    return [{"number": number,
             "action": "retain" if (repository.lower(), number) in members else "propose_add"}
            for number in numbers]
