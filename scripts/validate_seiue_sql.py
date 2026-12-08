#!/usr/bin/env python3
"""Execute the exact SEIUE calendar upsert against SQLite after all D1 migrations."""
from __future__ import annotations

import json
from pathlib import Path
import re
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys=ON")
for migration in sorted((ROOT / "migrations").glob("*.sql")):
    db.executescript(migration.read_text(encoding="utf-8"))

db.execute(
    "INSERT INTO schedule_sources (id,space_id,type,mode,external_place_id,data_state) "
    "VALUES ('src-M123','M123','seiue','production','2401','valid')"
)
db.execute(
    "UPDATE schedule_sources SET sync_lock_token='lock-1',sync_lock_until=? WHERE id='src-M123'",
    ("2026-12-08T03:00:00.000Z",),
)

implementation = (ROOT / "functions/_shared/seiueScheduleSync.ts").read_text(encoding="utf-8")
match = re.search(
    r"db\.prepare\(`(INSERT INTO calendar_entries "
    r"\(id,space_id,type,title,starts_at,ends_at,status,source,source_id,source_revision,blocks_booking,updated_at\)"
    r".*?ON CONFLICT\(space_id,source,source_id\).*?)`\)",
    implementation,
    re.S,
)
if not match:
    raise SystemExit("Could not extract the SEIUE calendar upsert from its implementation")
sql = match.group(1)
entry = {
    "id": "cal_1",
    "space_id": "M123",
    "type": "course",
    "title": "SQLite contract",
    "starts_at": "2026-12-08T01:00:00.000Z",
    "ends_at": "2026-12-08T02:00:00.000Z",
    "status": "active",
    "source": "seiue",
    "source_id": "2401:event:0",
    "source_revision": "rev-1",
    "blocks_booking": 1,
}

def write(item: dict[str, object], updated_at: str, lock: str) -> None:
    db.execute(sql, (updated_at, json.dumps([item]), "src-M123", lock))

write(entry, "2026-12-08T02:00:00.000Z", "lock-1")
write(entry, "2026-12-08T02:01:00.000Z", "lock-1")
rows = db.execute(
    "SELECT title,source_revision,status FROM calendar_entries WHERE space_id='M123'"
).fetchall()
if rows != [("SQLite contract", "rev-1", "active")]:
    raise SystemExit(f"Idempotent upsert failed: {rows!r}")

db.execute("UPDATE schedule_sources SET sync_lock_token='new-lock' WHERE id='src-M123'")
write({**entry, "title": "must not write"}, "2026-12-08T02:02:00.000Z", "old-lock")
rows = db.execute(
    "SELECT title FROM calendar_entries WHERE space_id='M123'"
).fetchall()
if rows != [("SQLite contract",)]:
    raise SystemExit(f"Stale sync worker bypassed lock fencing: {rows!r}")

print("SEIUE SQL PASS: migrations apply, extracted JSON1 upsert is idempotent, stale lock is fenced.")
