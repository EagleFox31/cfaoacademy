import subprocess
from pathlib import Path
import unittest
from secret_scan import git, log_options


def run(cwd, *args):
    subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True)


def test_imported_root_and_merge_patch_are_included(tmp_path):
    run(tmp_path, "init", "-b", "main")
    run(tmp_path, "config", "user.name", "Test")
    run(tmp_path, "config", "user.email", "test@example.invalid")
    (tmp_path / "main").write_text("existing main content")
    run(tmp_path, "add", ".")
    run(tmp_path, "commit", "-m", "base")
    base = git("rev-parse", "HEAD", cwd=tmp_path)
    run(tmp_path, "checkout", "--orphan", "imported")
    run(tmp_path, "rm", "-rf", ".")
    (tmp_path / "imported").write_text("imported-root-marker")
    run(tmp_path, "add", ".")
    run(tmp_path, "commit", "-m", "subtree original root")
    run(tmp_path, "checkout", "main")
    run(tmp_path, "merge", "--allow-unrelated-histories", "--no-commit", "imported")
    (tmp_path / "merge-only").write_text("merge-only-marker")
    run(tmp_path, "add", ".")
    run(tmp_path, "commit", "-m", "import subtree")
    options = log_options(base, tmp_path).split()
    patch = git("log", "-p", *options, cwd=tmp_path)
    assert "imported-root-marker" in patch
    assert "merge-only-marker" in patch
    assert "existing main content" not in patch
    assert base + ".." in options[-1]
    assert git("rev-parse", "HEAD", cwd=tmp_path) == log_options("", tmp_path).split()[-1]
    assert log_options("f" * 40, tmp_path) == log_options("", tmp_path)
    with unittest.TestCase().assertRaises(ValueError):
        log_options("--all", tmp_path)
