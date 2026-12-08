#!/usr/bin/env python3
"""Exercise the calendar overlap triggers against the committed SQLite migrations."""
from pathlib import Path
import sqlite3
import tempfile

ROOT = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(prefix="mac-calendar-") as tmp:
    db = sqlite3.connect(Path(tmp) / "test.sqlite")
    for migration in sorted((ROOT / "migrations").glob("*.sql")):
        db.executescript(migration.read_text(encoding="utf-8"))
    db.executescript((ROOT / "migrations/0002_seed_source_spaces.sql").read_text(encoding="utf-8"))
    db.execute("INSERT INTO calendar_entries (id,space_id,type,title,starts_at,ends_at,status,source,source_id) VALUES ('course-1','M104','course','Class','2026-12-09T09:00:00Z','2026-12-09T10:00:00Z','active','fixed','class-1')")
    db.execute("INSERT INTO calendar_entries (id,space_id,type,title,starts_at,ends_at,status,source,source_id) VALUES ('course-2','M104','course','Imported overlap','2026-12-09T09:30:00Z','2026-12-09T10:30:00Z','active','fixed','class-2')")
    try:
        db.execute("INSERT INTO calendar_entries (id,space_id,type,title,starts_at,ends_at,status,source,source_id) VALUES ('booking-1','M104','booking','Booking','2026-12-09T09:45:00Z','2026-12-09T10:15:00Z','active','booking','key-1')")
        raise AssertionError("Overlapping booking was accepted")
    except sqlite3.IntegrityError as error:
        assert "SPACE_TIME_CONFLICT" in str(error)
    db.execute("INSERT INTO calendar_entries (id,space_id,type,title,starts_at,ends_at,status,source,source_id) VALUES ('booking-2','M104','booking','Non-overlap','2026-12-09T10:30:00Z','2026-12-09T11:00:00Z','active','booking','key-2')")
    try:
        db.execute("UPDATE calendar_entries SET starts_at='2026-12-09T09:50:00Z' WHERE id='booking-2'")
        raise AssertionError("Overlapping update was accepted")
    except sqlite3.IntegrityError as error:
        assert "SPACE_TIME_CONFLICT" in str(error)
    db.close()
print("Calendar conflict triggers PASS: imported course overlaps remain representable; conflicting booking insert/update is rejected.")
