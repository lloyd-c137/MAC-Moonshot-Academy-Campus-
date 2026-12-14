-- Calendar timestamps are authored as ISO-8601 UTC, but older/imported rows
-- can carry explicit offsets. Compare instants rather than lexical strings so
-- semantically adjacent or non-overlapping entries cannot be false conflicts.
DROP TRIGGER IF EXISTS calendar_entries_reject_space_use_overlap_insert;
DROP TRIGGER IF EXISTS calendar_entries_reject_space_use_overlap_update;
DROP TRIGGER IF EXISTS calendar_entries_source_supersedes_user_use_insert;
DROP TRIGGER IF EXISTS calendar_entries_source_supersedes_user_use_update;

CREATE TRIGGER calendar_entries_reject_space_use_overlap_insert
BEFORE INSERT ON calendar_entries
WHEN NEW.status = 'active' AND NEW.blocks_booking = 1 AND NEW.type IN ('event', 'booking')
 AND EXISTS (
   SELECT 1 FROM calendar_entries existing
   WHERE existing.space_id = NEW.space_id
     AND existing.status = 'active' AND existing.blocks_booking = 1
     AND julianday(existing.starts_at) < julianday(NEW.ends_at)
     AND julianday(existing.ends_at) > julianday(NEW.starts_at)
 )
BEGIN
  SELECT RAISE(ABORT, 'SPACE_TIME_CONFLICT');
END;

CREATE TRIGGER calendar_entries_reject_space_use_overlap_update
BEFORE UPDATE OF space_id, starts_at, ends_at, status, blocks_booking, type ON calendar_entries
WHEN NEW.status = 'active' AND NEW.blocks_booking = 1
 AND NEW.type IN ('event', 'booking')
 AND EXISTS (
   SELECT 1 FROM calendar_entries existing
   WHERE existing.id <> NEW.id
     AND existing.space_id = NEW.space_id
     AND existing.status = 'active' AND existing.blocks_booking = 1
     AND julianday(existing.starts_at) < julianday(NEW.ends_at)
     AND julianday(existing.ends_at) > julianday(NEW.starts_at)
 )
BEGIN
  SELECT RAISE(ABORT, 'SPACE_TIME_CONFLICT');
END;

CREATE TRIGGER calendar_entries_source_supersedes_user_use_insert
AFTER INSERT ON calendar_entries
WHEN NEW.status = 'active' AND NEW.blocks_booking = 1 AND NEW.type IN ('course', 'closure')
BEGIN
  UPDATE calendar_entries SET status='conflict', updated_at=NEW.updated_at
    WHERE space_id=NEW.space_id AND id<>NEW.id AND status='active' AND blocks_booking=1
      AND type IN ('event','booking')
      AND julianday(starts_at) < julianday(NEW.ends_at)
      AND julianday(ends_at) > julianday(NEW.starts_at);
  UPDATE bookings SET status='conflict'
    WHERE status='confirmed' AND calendar_entry_id IN (
      SELECT id FROM calendar_entries WHERE space_id=NEW.space_id AND type='booking' AND status='conflict'
        AND julianday(starts_at) < julianday(NEW.ends_at)
        AND julianday(ends_at) > julianday(NEW.starts_at)
    );
  INSERT INTO audit_logs (id,actor_type,action,resource_type,resource_id,metadata_json)
    SELECT 'audit_' || lower(hex(randomblob(16))), 'system', 'calendar.source_conflict', 'calendar_entry', ce.id,
      json_object('sourceEntryId', NEW.id, 'spaceId', NEW.space_id)
    FROM calendar_entries ce WHERE ce.space_id=NEW.space_id AND ce.id<>NEW.id AND ce.status='conflict'
      AND ce.type IN ('event','booking')
      AND julianday(ce.starts_at) < julianday(NEW.ends_at)
      AND julianday(ce.ends_at) > julianday(NEW.starts_at);
END;

CREATE TRIGGER calendar_entries_source_supersedes_user_use_update
AFTER UPDATE OF space_id, starts_at, ends_at, status, blocks_booking, type ON calendar_entries
WHEN NEW.status = 'active' AND NEW.blocks_booking = 1 AND NEW.type IN ('course', 'closure')
BEGIN
  UPDATE calendar_entries SET status='conflict', updated_at=NEW.updated_at
    WHERE space_id=NEW.space_id AND id<>NEW.id AND status='active' AND blocks_booking=1
      AND type IN ('event','booking')
      AND julianday(starts_at) < julianday(NEW.ends_at)
      AND julianday(ends_at) > julianday(NEW.starts_at);
  UPDATE bookings SET status='conflict'
    WHERE status='confirmed' AND calendar_entry_id IN (
      SELECT id FROM calendar_entries WHERE space_id=NEW.space_id AND type='booking' AND status='conflict'
        AND julianday(starts_at) < julianday(NEW.ends_at)
        AND julianday(ends_at) > julianday(NEW.starts_at)
    );
  INSERT INTO audit_logs (id,actor_type,action,resource_type,resource_id,metadata_json)
    SELECT 'audit_' || lower(hex(randomblob(16))), 'system', 'calendar.source_conflict', 'calendar_entry', ce.id,
      json_object('sourceEntryId', NEW.id, 'spaceId', NEW.space_id)
    FROM calendar_entries ce WHERE ce.space_id=NEW.space_id AND ce.id<>NEW.id AND ce.status='conflict'
      AND ce.type IN ('event','booking')
      AND julianday(ce.starts_at) < julianday(NEW.ends_at)
      AND julianday(ce.ends_at) > julianday(NEW.starts_at);
END;
