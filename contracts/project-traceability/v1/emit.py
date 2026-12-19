"""Generate evidence from explicit pipeline inputs; never infer a successful check."""
import argparse
import hashlib
import json
from pathlib import Path
from jsonschema import Draft202012Validator, FormatChecker

HERE = Path(__file__).parent

def emit(payload):
    event = dict(payload)
    event["version"] = 1
    if "features" in event:
        event["features"] = sorted(event["features"])
    if "criteria" in event:
        event["criteria"] = sorted(event["criteria"], key=lambda c: (c["feature"], c["id"]))
        keys = [(c["feature"], c["id"]) for c in event["criteria"]]
        if len(keys) != len(set(keys)) or any(f not in event["features"] for f, _ in keys):
            raise ValueError("Duplicate or unrelated criterion")
    event.pop("id", None)
    canonical = json.dumps(event, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    event["id"] = hashlib.sha256(canonical.encode()).hexdigest()
    schema = json.loads((HERE / "evidence.schema.json").read_text(encoding="utf-8"))
    Draft202012Validator(schema, format_checker=FormatChecker()).validate(event)
    return event

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("input", type=Path)
    args = parser.parse_args()
    print(json.dumps(emit(json.loads(args.input.read_text(encoding="utf-8"))),
                     ensure_ascii=False, indent=2))
