#!/usr/bin/env python3
"""Fail closed on high-confidence credentials or private firmware dumps in tracked source."""
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
PATTERNS = {
    "private-key": re.compile(rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    "github-token": re.compile(rb"\bgh[pousr]_[A-Za-z0-9_]{30,}\b"),
    "cloudflare-token": re.compile(rb"\b(?:cfat|v1\.0-)[A-Za-z0-9_-]{40,}\b"),
    "aws-access-key": re.compile(rb"\bAKIA[0-9A-Z]{16}\b"),
    "bearer-token": re.compile(rb"(?i)authorization\s*[:=]\s*bearer\s+[A-Za-z0-9._~+/-]{32,}"),
}
PRIVATE_DUMP = re.compile(r"(?:^|/)(?:app0|firmware|device)[-_].*\.(?:bin|dump)$", re.I)

tracked = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, check=True, capture_output=True).stdout.split(b"\0")
findings: list[tuple[str, str]] = []
checked = 0
for raw in tracked:
    if not raw:
        continue
    rel = raw.decode("utf-8", "replace")
    if PRIVATE_DUMP.search(rel):
        findings.append(("private-firmware-dump", rel))
        continue
    path = ROOT / rel
    try:
        data = path.read_bytes()
    except OSError:
        continue
    checked += 1
    if b"\0" in data[:8192]:
        continue
    for category, pattern in PATTERNS.items():
        if pattern.search(data):
            findings.append((category, rel))

if findings:
    print(f"Public data audit FAILED ({checked} tracked text files checked):")
    for category, rel in sorted(set(findings)):
        print(f"{category}: {rel}")
    sys.exit(1)
print(f"Public data audit PASS ({checked} tracked files checked; no high-confidence credentials or private firmware dumps).")
