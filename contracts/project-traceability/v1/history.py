"""Read-only GitHub history snapshot using gh pagination."""
import json
import subprocess
import re

def snapshot(repository, endpoint):
    if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repository):
        raise ValueError("Invalid repository")
    if endpoint not in ("issues", "pulls"):
        raise ValueError("Invalid endpoint")
    raw = subprocess.run(["gh", "api", "--paginate", "--slurp",
                          f"repos/{repository}/{endpoint}?state=all&per_page=100"],
                         check=True, capture_output=True, text=True)
    return [item for page in json.loads(raw.stdout) for item in page]

def candidates(catalog, records):
    ids = {f["id"] for f in catalog["features"]}
    result = []
    for record in records:
        text = (record.get("title") or "") + "\n" + (record.get("body") or "")
        refs = sorted(set(re.findall(r"(?<![\w-])ACADEMY-(?:\d{2}|T)-\d+(?:\.\d+)?(?![\w.-])", text)) & ids)
        if refs:
            result.append({"number": record["number"], "features": refs,
                           "status": "candidate", "url": record.get("html_url")})
    return result
