"""Compatibility entry point to the shared traceability engine."""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "cfao-projets" / "api"))
from traceability_v1.delivery import observation, latest_deployment, latest_status  # noqa: E402,F401
