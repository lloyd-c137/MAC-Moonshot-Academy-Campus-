#!/usr/bin/env python3
"""Exercise the calendar overlap triggers against the committed SQLite migrations."""
from pathlib import Path
import sqlite3
import threading
import tempfile

ROOT = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory(prefix="mac-calendar-") as tmp:
    db = sqlite3.connect(Path(tmp) / "test.sqlite")
    for migration in sorted((ROOT / "migrations").glob("*.sql")):
        db.executescript(migration.read_text(encoding="utf-8"))
    db.executescript((ROOT / "migrations/0002_seed_source_spaces.sql").read_text(encoding="utf-8"))
    db.execute("INSERT INTO calendar_entries (id,space_id,type,title,starts_at,ends_at,status,source,source_id) VALUES ('course-1','M104','course','Class','2026-12-09T09:00:00Z','2026-12-09T10:00:00Z','active','fixed','class-1')")
    db.execute("INSERT INTO calendar_entries (id,space_id,type,title,starts_at,ends_at,status,source,source_id) VALUES ('course-2','M104','course','Imported overlap','2026-12-09T09:30:00Z','2026-12-09T10:30:00Z','active','fixed','class-2')")
    # Offset-bearing imported rows and UTC API writes represent instants, not
    # lexically comparable text. Reject real overlap while allowing adjacency.
    db.execute("INSERT INTO calendar_entries (id,space_id,type,title,starts_at,ends_at,status,source,source_id) VALUES ('course-offset','M105','course','Offset class','2026-12-09T08:30:00+08:00','2026-12-09T09:00:00+08:00','active','fixed','offset-class')")
    try:
        db.execute("INSERT INTO calendar_entries (id,space_id,type,title,starts_at,ends_at,status,source,source_id) VALUES ('booking-offset-overlap','M105','booking','UTC overlap','2026-12-09T00:45:00Z','2026-12-09T01:15:00Z','active','booking','offset-overlap')")
        raise AssertionError("UTC booking overlapping an offset course was accepted")
    except sqlite3.IntegrityError as error:
        assert "SPACE_TIME_CONFLICT" in str(error)
    db.execute("INSERT INTO calendar_entries (id,space_id,type,title,starts_at,ends_at,status,source,source_id) VALUES ('booking-offset-adjacent','M105','booking','UTC adjacent','2026-12-09T01:00:00Z','2026-12-09T01:30:00Z','active','booking','offset-adjacent')")
    db.execute("INSERT INTO calendar_entries (id,space_id,type,title,starts_at,ends_at,status,source,source_id) VALUES ('course-offset-correction','M105','course','Offset source correction','2026-12-09T09:10:00+08:00','2026-12-09T09:20:00+08:00','active','fixed','offset-correction')")
    offset_status = db.execute("SELECT status FROM calendar_entries WHERE id='booking-offset-adjacent'").fetchone()
    assert offset_status == ('conflict',), f"Offset course correction did not flag overlapping UTC booking: {offset_status}"
    try:
        db.execute("INSERT INTO calendar_entries (id,space_id,type,title,starts_at,ends_at,status,source,source_id) VALUES ('booking-1','M104','booking','Booking','2026-12-09T09:45:00Z','2026-12-09T10:15:00Z','active','booking','key-1')")
        raise AssertionError("Overlapping booking was accepted")
    except sqlite3.IntegrityError as error:
        assert "SPACE_TIME_CONFLICT" in str(error)
    db.execute("INSERT INTO calendar_entries (id,space_id,type,title,starts_at,ends_at,status,source,source_id) VALUES ('booking-2','M104','booking','Non-overlap','2026-12-09T10:30:00Z','2026-12-09T11:00:00Z','active','booking','key-2')")
    db.execute("INSERT INTO users (id,identity_provider,provider_subject,role,verified_at) VALUES ('member-1','test','member-1','member','2026-12-01T00:00:00Z')")
    db.execute("INSERT INTO bookings (id,calendar_entry_id,user_id,idempotency_key) VALUES ('booking-record-2','booking-2','member-1','key-2')")
    try:
        db.execute("UPDATE calendar_entries SET starts_at='2026-12-09T09:50:00Z' WHERE id='booking-2'")
        raise AssertionError("Overlapping update was accepted")
    except sqlite3.IntegrityError as error:
        assert "SPACE_TIME_CONFLICT" in str(error)
    db.execute("INSERT INTO calendar_entries (id,space_id,type,title,starts_at,ends_at,status,source,source_id) VALUES ('course-3','M104','course','Authoritative source correction','2026-12-09T10:45:00Z','2026-12-09T11:30:00Z','active','fixed','class-3')")
    row = db.execute("SELECT ce.status, b.status FROM calendar_entries ce JOIN bookings b ON b.calendar_entry_id=ce.id WHERE ce.id='booking-2'").fetchone()
    assert row == ('conflict', 'conflict'), f"Source course did not surface booking conflict: {row}"
    db.close()

    barrier = threading.Barrier(2)
    outcomes = []
    def attempt_booking(index: int) -> None:
        conn = sqlite3.connect(Path(tmp) / "test.sqlite", timeout=10)
        try:
            barrier.wait(timeout=5)
            conn.execute("INSERT INTO calendar_entries (id,space_id,type,title,starts_at,ends_at,status,source,source_id) VALUES (?,?, 'booking','Concurrent booking',?,'2026-12-09T13:00:00Z','active','booking',?)",
                         (f'race-{index}', 'M104', '2026-12-09T12:00:00Z', f'race-key-{index}'))
            conn.commit()
            outcomes.append("accepted")
        except sqlite3.IntegrityError as error:
            conn.rollback()
            assert "SPACE_TIME_CONFLICT" in str(error)
            outcomes.append("conflict")
        finally:
            conn.close()
    threads = [threading.Thread(target=attempt_booking, args=(index,)) for index in range(2)]
    for thread in threads: thread.start()
    for thread in threads: thread.join(timeout=15)
    assert all(not thread.is_alive() for thread in threads), "Concurrent booking test hung"
    assert sorted(outcomes) == ["accepted", "conflict"], f"Concurrent booking race was not serialized: {outcomes}"
print("Calendar conflict triggers PASS: UTC/offset overlap and adjacency, source precedence across offsets, and serialized concurrent booking race.")
