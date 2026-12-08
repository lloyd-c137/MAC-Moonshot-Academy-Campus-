#!/usr/bin/env python3
"""Validate only the committed Staging config template; never reads or prints secret values."""
from __future__ import annotations

from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
path = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "wrangler.staging.toml.example"
if not path.is_absolute():
    path = ROOT / path
text = path.read_text(encoding="utf-8")

def value(section: str, key: str) -> str | None:
    if section:
        match = re.search(rf"(?ms)^\[{re.escape(section)}\]\s*$(.*?)(?=^\[|\Z)", text)
        if not match:
            return None
        body = match.group(1)
    else:
        body = text.split("[", 1)[0]
    item = re.search(rf'(?m)^{re.escape(key)}\s*=\s*"([^"]*)"\s*$', body)
    return item.group(1) if item else None

def entries(section: str) -> list[dict[str, str]]:
    parts = re.split(r"(?m)^\[\[" + re.escape(section) + r"\]\]\s*$", text)
    rows: list[dict[str, str]] = []
    if len(parts) < 2:
        return rows
    for part in parts[1:]:
        body = part.split("\n[[", 1)[0]
        rows.append({key: val for key, val in re.findall(r'(?m)^([a-zA-Z0-9_]+)\s*=\s*"([^"]*)"\s*$', body)})
    return rows
is_template = path.name.endswith(".example")
errors: list[str] = []
if value("", "name") != "mac-mvp-staging":
    errors.append("project name must be mac-mvp-staging")
if value("", "pages_build_output_dir") != "./dist":
    errors.append("Pages output must be ./dist")
if value("vars", "MAC_ENV") != "staging":
    errors.append("MAC_ENV must be staging")
for key in ("SEIUE_CLIENT_ID", "SEIUE_CLIENT_SECRET", "STAGING_ADMIN_LOGIN_SECRET", "STAGING_MEMBER_LOGIN_SECRET", "TAB_OTA_SIGNING_KEY_PEM"):
    if re.search(rf"(?m)^{re.escape(key)}\s*=", re.search(r"(?ms)^\[vars\]\s*$(.*?)(?=^\[|\Z)", text).group(1) if re.search(r"(?ms)^\[vars\]\s*$(.*?)(?=^\[|\Z)", text) else ""):
        errors.append(f"secret {key} must not be stored in [vars]")
d1s = entries("d1_databases")
if len(d1s) != 1 or d1s[0].get("binding") != "DB" or d1s[0].get("database_name") != "mac-mvp-staging":
    errors.append("Staging must bind its own dedicated mac-mvp-staging D1, never Production general")
elif is_template:
    if "REPLACE_WITH_DEDICATED_STAGING_D1_ID" not in str(d1s[0].get("database_id", "")):
        errors.append("template D1 ID must remain an explicit dedicated Staging placeholder")
elif not re.fullmatch(r"[0-9a-fA-F-]{36}", str(d1s[0].get("database_id", ""))) or "REPLACE_WITH" in str(d1s[0].get("database_id", "")):
    errors.append("dedicated D1 database_id must be a concrete UUID (placeholder remains)")
r2 = {item.get("binding"): item.get("bucket_name") for item in entries("r2_buckets")}
if r2.get("FRAMES") != "mac-mvp-staging" or r2.get("FIRMWARE") != "mac-mvp-staging":
    errors.append("FRAMES and FIRMWARE must bind only the private mac-mvp-staging bucket")
if errors:
    print("Staging config NOT_READY:")
    for error in errors:
        print(f"- {error}")
    sys.exit(1)
print(("Staging template structurally valid (deployment requires a separate dedicated Staging D1)." if is_template else "Staging config PASS: isolated project, staging env, dedicated D1 and private R2 bindings; secret values absent from vars."))
