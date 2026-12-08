#!/usr/bin/env python3
"""Repository-side release-candidate checks. This script never deploys or mutates Cloudflare."""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]


def fail(message: str) -> None:
    print(f"RELEASE GATE FAIL: {message}", file=sys.stderr)
    raise SystemExit(1)


try:
    commit = subprocess.run(
        ["git", "rev-parse", "HEAD"], cwd=ROOT, check=True, capture_output=True, text=True
    ).stdout.strip()
except (OSError, subprocess.CalledProcessError) as error:
    fail(f"cannot identify source commit ({error})")

if not re.fullmatch(r"[0-9a-f]{40}", commit):
    fail("source commit SHA is malformed")

migrations = sorted((ROOT / "migrations").glob("*.sql"))
versions: list[str] = []
for migration in migrations:
    match = re.match(r"^(\d{4})_[a-z0-9_]+\.sql$", migration.name)
    if not match:
        fail(f"migration filename is not versioned: {migration.name}")
    versions.append(match.group(1))
expected = [f"{index:04d}" for index in range(1, len(versions) + 1)]
if not versions or versions != expected:
    fail(f"migration sequence must be contiguous from 0001; found {versions}")
migration_hash = hashlib.sha256(
    b"\n".join(f"{path.name}:{hashlib.sha256(path.read_bytes()).hexdigest()}".encode() for path in migrations)
).hexdigest()
for migration in migrations:
    sql = migration.read_text(encoding="utf-8")
    if re.search(r"(?im)^\s*DROP\s+(?:TABLE|COLUMN)\b|\bALTER\s+TABLE\b[^;]*\bDROP\s+COLUMN\b", sql):
        fail(f"destructive schema removal requires a separately reviewed migration plan: {migration.name}")

base_ref = os.environ.get("GITHUB_BASE_REF")
changed_paths: list[str] = []
if base_ref:
    base = f"origin/{base_ref}"
    base_exists = subprocess.run(["git", "rev-parse", "--verify", base], cwd=ROOT, capture_output=True)
    if base_exists.returncode:
        fail(f"PR base ref {base} is unavailable; cannot run the data-change gate")
    diff_args = ["git", "diff", "--name-only", "--diff-filter=ACMR", f"{base}...HEAD"]
    migration_changes = subprocess.run(
        ["git", "diff", "--name-status", "--diff-filter=ACMRD", f"{base}...HEAD", "--", "migrations/"],
        cwd=ROOT,
        check=True,
        capture_output=True,
        text=True,
    ).stdout.splitlines()
    changed_existing = [line for line in migration_changes if line.startswith(("M\t", "D\t", "R"))]
    if changed_existing:
        fail("an existing migration was edited or removed; migrations already applied in Production are immutable")
else:
    parent = subprocess.run(["git", "rev-parse", "--verify", "HEAD^"], cwd=ROOT, capture_output=True)
    diff_args = ["git", "diff", "--name-only", "--diff-filter=ACMRD", "HEAD^", "HEAD"] if not parent.returncode else ["git", "diff", "--name-only", "--diff-filter=ACMRD"]
diff = subprocess.run(diff_args, cwd=ROOT, check=True, capture_output=True, text=True)
changed_paths.extend(path for path in diff.stdout.splitlines() if path)
if not base_ref:
    working = subprocess.run(["git", "diff", "--name-only", "--diff-filter=ACMRD"], cwd=ROOT, check=True, capture_output=True, text=True)
    staged = subprocess.run(["git", "diff", "--cached", "--name-only", "--diff-filter=ACMRD"], cwd=ROOT, check=True, capture_output=True, text=True)
    changed_paths.extend(path for path in (*working.stdout.splitlines(), *staged.stdout.splitlines()) if path)
untracked = subprocess.run(["git", "ls-files", "--others", "--exclude-standard"], cwd=ROOT, check=True, capture_output=True, text=True)
changed_paths.extend(path for path in untracked.stdout.splitlines() if path)

restricted_prefixes = (
    "data/tab/source/",
    "data/tab/reconstructed/",
    "data/tab/pilots/",
)
restricted_files = {
    "firmware/tab/include/tab/device_config.local.h",
    "firmware/tab/include/tab/device_config.h",
    ".dev.vars",
    ".env",
}
restricted_changes = sorted({
    path for path in changed_paths
    if path in restricted_files or path.startswith(restricted_prefixes)
})
if restricted_changes:
    fail("school schedule exports, pilot data, or local provisioning files changed; obtain data authorization and use the governed private import path")

staging_validator = subprocess.run(
    [sys.executable, str(ROOT / "scripts/validate_staging_config.py")],
    cwd=ROOT,
    capture_output=True,
    text=True,
)
if staging_validator.returncode:
    fail("Staging resource isolation template failed validation")

auth_source = (ROOT / "functions/_shared/stagingAuth.ts").read_text(encoding="utf-8")
auth_test = (ROOT / "scripts/test_staging_auth.ts").read_text(encoding="utf-8")
if "env.MAC_ENV === 'staging'" not in auth_source:
    fail("staging login must require exact MAC_ENV=staging")
if "MAC_ENV: 'production'" not in auth_test or "stagingLogin" not in auth_test:
    fail("production rejection of the staging login is not covered by the auth regression")

dist = ROOT / "dist"
if not dist.is_dir():
    fail("dist is absent; build the production bundle before running the release gate")
forbidden_names = (
    "2026-27-block-schedule-source.csv",
    "week12-schedule.csv",
    "week12-schedule.json",
    "shared-block-timetable.json",
    "device_config.h",
    ".dev.vars",
)
for path in dist.rglob("*"):
    if not path.is_file():
        continue
    if any(name in path.as_posix() for name in forbidden_names):
        fail(f"private or development-only asset is present in the client bundle: {path.relative_to(dist)}")
    if path.suffix.lower() in {".csv", ".xlsx", ".bin", ".pem"}:
        fail(f"unexpected data or binary asset is present in the client bundle: {path.relative_to(dist)}")
    if path.suffix.lower() in {".js", ".css", ".html", ".json", ".svg", ".txt"}:
        try:
            content = path.read_bytes()
        except OSError as error:
            fail(f"cannot inspect built asset {path.relative_to(dist)} ({error})")
        if b"STAGING_ADMIN_LOGIN_SECRET=" in content or b"STAGING_MEMBER_LOGIN_SECRET=" in content:
            fail(f"a Staging secret assignment leaked into the client bundle: {path.relative_to(dist)}")

receipt = {
    "releaseGate": "mac-mvp-v1-candidate-v1",
    "sourceCommit": commit,
    "migrationVersions": versions,
    "migrationSetSha256": migration_hash,
    "checks": {
        "sourceCommitTraceability": "PASS",
        "contiguousMigrations": "PASS",
        "migrationCompatibility": "PASS (no destructive table/column removal; existing base migrations immutable)",
        "stagingResourceIsolationTemplate": "PASS",
        "stagingLoginProductionGuard": "PASS (covered by test:staging-auth)",
        "clientBundleSensitiveAssetBoundary": "PASS",
        "restrictedDataChangeGate": "PASS",
    },
    "scope": "repository candidate only; not Cloudflare resource verification, deployment authorization, or production acceptance",
}
print(json.dumps(receipt, indent=2))
summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
if summary_path:
    with open(summary_path, "a", encoding="utf-8") as summary:
        summary.write(
            "## MAC release candidate preflight\n\n"
            f"- Source commit: `{commit}`\n"
            f"- Migrations: `{versions[0]}–{versions[-1]}` ({len(versions)} files)\n"
            f"- Migration set SHA-256: `{migration_hash}`\n"
            "- Repository checks passed. This is not Production approval or deployment evidence.\n"
        )
