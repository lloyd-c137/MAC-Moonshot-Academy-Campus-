-- Private server-generated mono1 frame metadata. The object bytes remain in private R2.
CREATE TABLE IF NOT EXISTS device_frames (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE RESTRICT,
  local_date TEXT NOT NULL,
  effective_from TEXT NOT NULL,
  effective_until TEXT NOT NULL,
  frame_revision TEXT NOT NULL,
  schedule_revision TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('fixed', 'seiue')),
  source_mode TEXT NOT NULL CHECK (source_mode IN ('demo', 'production')),
  data_state TEXT NOT NULL CHECK (data_state IN ('valid', 'stale', 'unavailable')),
  profile_json TEXT NOT NULL CHECK (json_valid(profile_json)),
  object_key TEXT NOT NULL UNIQUE,
  byte_length INTEGER NOT NULL CHECK (byte_length > 0),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  renderer_version TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (local_date GLOB '????-??-??'),
  CHECK (effective_from < effective_until),
  UNIQUE (space_id, local_date, frame_revision)
);
CREATE INDEX IF NOT EXISTS idx_device_frames_timeline ON device_frames(space_id, local_date, effective_from, effective_until);
