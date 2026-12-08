-- Calendar events and bookings must not overlap another blocking space use.
-- Course/course overlaps remain importable so source conflicts can be surfaced.
CREATE TRIGGER IF NOT EXISTS calendar_entries_reject_space_use_overlap_insert
BEFORE INSERT ON calendar_entries
WHEN NEW.status = 'active' AND NEW.blocks_booking = 1
 AND EXISTS (
   SELECT 1 FROM calendar_entries existing
   WHERE existing.space_id = NEW.space_id
     AND existing.status = 'active' AND existing.blocks_booking = 1
     AND existing.starts_at < NEW.ends_at AND existing.ends_at > NEW.starts_at
     AND (NEW.type IN ('event', 'booking') OR existing.type IN ('event', 'booking'))
 )
BEGIN
  SELECT RAISE(ABORT, 'SPACE_TIME_CONFLICT');
END;

CREATE TRIGGER IF NOT EXISTS calendar_entries_reject_space_use_overlap_update
BEFORE UPDATE OF space_id, starts_at, ends_at, status, blocks_booking, type ON calendar_entries
WHEN NEW.status = 'active' AND NEW.blocks_booking = 1
 AND EXISTS (
   SELECT 1 FROM calendar_entries existing
   WHERE existing.id <> NEW.id
     AND existing.space_id = NEW.space_id
     AND existing.status = 'active' AND existing.blocks_booking = 1
     AND existing.starts_at < NEW.ends_at AND existing.ends_at > NEW.starts_at
     AND (NEW.type IN ('event', 'booking') OR existing.type IN ('event', 'booking'))
 )
BEGIN
  SELECT RAISE(ABORT, 'SPACE_TIME_CONFLICT');
END;
