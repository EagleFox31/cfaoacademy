"""Scan the actual checked-out revision, including imported root and merge patches."""
import os
import re
import subprocess


def git(*args, cwd=None):
    return subprocess.check_output(["git", *args], cwd=cwd, text=True).strip()


def log_options(base, cwd=None):
    head = git("rev-parse", "HEAD", cwd=cwd)
    # Empty base (manual run/new branch) and inaccessible pre-push revisions
    # fall back to the complete history reachable from HEAD, never a partial scan.
    revision = head
    if base and base != "0" * 40:
        if not re.fullmatch(r"[0-9a-f]{40}", base):
            raise ValueError("Invalid scan base")
        exists = subprocess.run(["git", "cat-file", "-e", base + "^{commit}"],
                                cwd=cwd, stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL).returncode == 0
        if exists:
            revision = f"{base}..{head}"
    return f"--full-history --root --diff-merges=first-parent {revision}"


if __name__ == "__main__":
    options = log_options(os.environ.get("SCAN_BASE", ""))
    subprocess.run(["gitleaks", "detect", "--source", ".", "--redact",
                    "--exit-code=2", "--log-opts=" + options], check=True)
