-- User-authored events/bookings cannot overlap any blocking use. Course and
-- closure imports remain authoritative: they may supersede a booking/event,
-- which is moved to conflict in the same write transaction below.
CREATE TRIGGER IF NOT EXISTS calendar_entries_reject_space_use_overlap_insert
BEFORE INSERT ON calendar_entries
WHEN NEW.status = 'active' AND NEW.blocks_booking = 1 AND NEW.type IN ('event', 'booking')
 AND EXISTS (
   SELECT 1 FROM calendar_entries existing
   WHERE existing.space_id = NEW.space_id
     AND existing.status = 'active' AND existing.blocks_booking = 1
     AND existing.starts_at < NEW.ends_at AND existing.ends_at > NEW.starts_at
 )
BEGIN
  SELECT RAISE(ABORT, 'SPACE_TIME_CONFLICT');
END;

CREATE TRIGGER IF NOT EXISTS calendar_entries_reject_space_use_overlap_update
BEFORE UPDATE OF space_id, starts_at, ends_at, status, blocks_booking, type ON calendar_entries
WHEN NEW.status = 'active' AND NEW.blocks_booking = 1
 AND NEW.type IN ('event', 'booking')
 AND EXISTS (
   SELECT 1 FROM calendar_entries existing
   WHERE existing.id <> NEW.id
     AND existing.space_id = NEW.space_id
     AND existing.status = 'active' AND existing.blocks_booking = 1
     AND existing.starts_at < NEW.ends_at AND existing.ends_at > NEW.starts_at
 )
BEGIN
  SELECT RAISE(ABORT, 'SPACE_TIME_CONFLICT');
END;

CREATE TRIGGER IF NOT EXISTS calendar_entries_source_supersedes_user_use_insert
AFTER INSERT ON calendar_entries
WHEN NEW.status = 'active' AND NEW.blocks_booking = 1 AND NEW.type IN ('course', 'closure')
BEGIN
  UPDATE calendar_entries SET status='conflict', updated_at=NEW.updated_at
    WHERE space_id=NEW.space_id AND id<>NEW.id AND status='active' AND blocks_booking=1
      AND type IN ('event','booking') AND starts_at < NEW.ends_at AND ends_at > NEW.starts_at;
  UPDATE bookings SET status='conflict'
    WHERE status='confirmed' AND calendar_entry_id IN (
      SELECT id FROM calendar_entries WHERE space_id=NEW.space_id AND type='booking' AND status='conflict'
        AND starts_at < NEW.ends_at AND ends_at > NEW.starts_at
    );
  INSERT INTO audit_logs (id,actor_type,action,resource_type,resource_id,metadata_json)
    SELECT 'audit_' || lower(hex(randomblob(16))), 'system', 'calendar.source_conflict', 'calendar_entry', ce.id,
      json_object('sourceEntryId', NEW.id, 'spaceId', NEW.space_id)
    FROM calendar_entries ce WHERE ce.space_id=NEW.space_id AND ce.id<>NEW.id AND ce.status='conflict'
      AND ce.type IN ('event','booking') AND ce.starts_at < NEW.ends_at AND ce.ends_at > NEW.starts_at;
END;

CREATE TRIGGER IF NOT EXISTS calendar_entries_source_supersedes_user_use_update
AFTER UPDATE OF space_id, starts_at, ends_at, status, blocks_booking, type ON calendar_entries
WHEN NEW.status = 'active' AND NEW.blocks_booking = 1 AND NEW.type IN ('course', 'closure')
BEGIN
  UPDATE calendar_entries SET status='conflict', updated_at=NEW.updated_at
    WHERE space_id=NEW.space_id AND id<>NEW.id AND status='active' AND blocks_booking=1
      AND type IN ('event','booking') AND starts_at < NEW.ends_at AND ends_at > NEW.starts_at;
  UPDATE bookings SET status='conflict'
    WHERE status='confirmed' AND calendar_entry_id IN (
      SELECT id FROM calendar_entries WHERE space_id=NEW.space_id AND type='booking' AND status='conflict'
        AND starts_at < NEW.ends_at AND ends_at > NEW.starts_at
    );
  INSERT INTO audit_logs (id,actor_type,action,resource_type,resource_id,metadata_json)
    SELECT 'audit_' || lower(hex(randomblob(16))), 'system', 'calendar.source_conflict', 'calendar_entry', ce.id,
      json_object('sourceEntryId', NEW.id, 'spaceId', NEW.space_id)
    FROM calendar_entries ce WHERE ce.space_id=NEW.space_id AND ce.id<>NEW.id AND ce.status='conflict'
      AND ce.type IN ('event','booking') AND ce.starts_at < NEW.ends_at AND ce.ends_at > NEW.starts_at;
END;
