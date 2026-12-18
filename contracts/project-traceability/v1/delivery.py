"""Normalize GitHub deployment status observations, not availability proofs."""
def observation(payload):
    deployment = payload["deployment"]
    status = payload["deployment_status"]
    state = status["state"]
    if state not in {"queued", "pending", "in_progress", "success", "failure", "error", "inactive"}:
        raise ValueError("Unknown deployment state")
    return {"source": "github", "type": "deployment_status",
            "id": str(status["id"]), "deployment_id": str(deployment["id"]),
            "repository": payload["repository"]["full_name"],
            "revision": deployment["sha"],
            "environment": status.get("environment") or deployment["environment"],
            "occurred_at": status["created_at"], "state": state,
            "availability": "unverified"}
