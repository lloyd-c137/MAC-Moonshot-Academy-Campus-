-- Cache key for all display-affecting calendar/source input, including events and availability.
-- Existing rows intentionally remain uncacheable until rebuilt from the shared Space Calendar.
ALTER TABLE device_frames ADD COLUMN projection_revision TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_device_frames_projection ON device_frames(space_id, local_date, projection_revision, effective_from);
