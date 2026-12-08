#!/usr/bin/env python3
"""Validate the local MAC M0 SQLite/D1 schema and deterministic catalog seed."""
from pathlib import Path
import sqlite3
import tempfile

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "migrations"

with tempfile.TemporaryDirectory(prefix="mac-m0-") as tmp:
    db = sqlite3.connect(Path(tmp) / "mac-m0.sqlite")
    db.execute("PRAGMA foreign_keys = ON")
    for migration in sorted(MIGRATIONS.glob("*.sql")):
        db.executescript(migration.read_text(encoding="utf-8"))

    spaces = db.execute("SELECT count(*) FROM spaces").fetchone()[0]
    policies = db.execute("SELECT count(*) FROM space_policies").fetchone()[0]
    enabled = db.execute("SELECT count(*) FROM space_policies WHERE bookable != 0").fetchone()[0]
    public = db.execute("SELECT count(*) FROM spaces WHERE public_readable != 0").fetchone()[0]
    assert spaces == 165, f"expected 165 catalog spaces, got {spaces}"
    assert policies == spaces, f"space policy coverage mismatch: {policies}/{spaces}"
    assert enabled == 0, f"catalog seed unexpectedly enabled {enabled} spaces for booking"
    assert public == 0, f"catalog seed unexpectedly marked {public} spaces publicly readable"

    # The DB itself enforces a single current device binding in both directions.
    db.execute("INSERT INTO devices(id, state) VALUES ('d1', 'active'), ('d2', 'active')")
    db.execute("INSERT INTO device_bindings(id, device_id, space_id, binding_revision) VALUES ('b1', 'd1', 'M104', 1)")
    for values, expected in [
        (("b2", "d2", "M104", 1), "space"),
        (("b3", "d1", "M103", 2), "device"),
    ]:
        try:
            db.execute("INSERT INTO device_bindings(id, device_id, space_id, binding_revision) VALUES (?, ?, ?, ?)", values)
        except sqlite3.IntegrityError:
            continue
        raise AssertionError(f"active device binding uniqueness was not enforced ({expected})")
    db.execute("UPDATE device_bindings SET revoked_at='2026-12-08T00:00:00Z' WHERE id='b1'")
    db.execute("INSERT INTO device_bindings(id, device_id, space_id, binding_revision) VALUES ('b4', 'd1', 'M103', 2)")

    # Do not silently allow a schedule source switch for a space.
    db.execute("INSERT INTO schedule_sources(id, space_id, type, mode) VALUES ('source1', 'M104', 'fixed', 'demo')")
    try:
        db.execute("INSERT INTO schedule_sources(id, space_id, type, mode) VALUES ('source2', 'M104', 'seiue', 'production')")
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError("one-source-per-space invariant was not enforced")

    violations = db.execute("PRAGMA foreign_key_check").fetchall()
    assert not violations, violations
    print(f"M0 schema PASS: {spaces} spaces, booking/public reads default-closed, active binding uniqueness, source uniqueness, FK integrity.")
