-- MAC MVP V1 core schema. Apply to a fresh D1 database with wrangler migrations.
-- Geometry, schedule imports and booking writes are intentionally not seeded here.
-- D1 enforces SQLite foreign keys by default; migrations must not toggle PRAGMA foreign_keys.

CREATE TABLE IF NOT EXISTS spaces (
  id TEXT PRIMARY KEY,
  code TEXT,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  series TEXT NOT NULL,
  capacity INTEGER CHECK (capacity IS NULL OR capacity >= 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  public_readable INTEGER NOT NULL DEFAULT 0 CHECK (public_readable IN (0, 1)),
  source_catalog TEXT NOT NULL DEFAULT 'FF01_SOURCE_ROOM_CATALOG',
  source_geometry_status TEXT NOT NULL DEFAULT 'UNRESOLVED',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS space_policies (
  space_id TEXT PRIMARY KEY REFERENCES spaces(id) ON DELETE RESTRICT,
  bookable INTEGER NOT NULL DEFAULT 0 CHECK (bookable IN (0, 1)),
  opening_hours_json TEXT,
  booking_rules_json TEXT,
  capabilities_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (opening_hours_json IS NULL OR json_valid(opening_hours_json)),
  CHECK (booking_rules_json IS NULL OR json_valid(booking_rules_json)),
  CHECK (json_valid(capabilities_json))
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  identity_provider TEXT NOT NULL,
  provider_subject TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('member', 'admin')),
  display_name TEXT,
  state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'suspended', 'deleted')),
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (identity_provider, provider_subject)
);

CREATE TABLE IF NOT EXISTS user_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_expiry ON user_sessions(user_id, expires_at);

CREATE TABLE IF NOT EXISTS schedule_sources (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL UNIQUE REFERENCES spaces(id) ON DELETE RESTRICT,
  type TEXT NOT NULL CHECK (type IN ('fixed', 'seiue')),
  mode TEXT NOT NULL CHECK (mode IN ('demo', 'production')),
  external_place_id TEXT,
  coverage_start TEXT,
  coverage_end TEXT,
  data_state TEXT NOT NULL DEFAULT 'unavailable' CHECK (data_state IN ('valid', 'stale', 'unavailable')),
  last_success_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (coverage_start IS NULL OR coverage_end IS NULL OR coverage_start <= coverage_end)
);

CREATE TABLE IF NOT EXISTS schedule_rules (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE RESTRICT,
  source_id TEXT NOT NULL REFERENCES schedule_sources(id) ON DELETE RESTRICT,
  source_record_id TEXT,
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  week_pattern TEXT NOT NULL DEFAULT 'every' CHECK (week_pattern IN ('every', 'odd', 'even')),
  starts_on TEXT NOT NULL,
  ends_on TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  title TEXT NOT NULL,
  teacher TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'cancelled')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (starts_on <= ends_on),
  CHECK (starts_at < ends_at)
);
CREATE INDEX IF NOT EXISTS idx_schedule_rules_space_day ON schedule_rules(space_id, weekday, starts_on, ends_on);

CREATE TABLE IF NOT EXISTS schedule_exceptions (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE RESTRICT,
  source_id TEXT REFERENCES schedule_sources(id) ON DELETE RESTRICT,
  source_record_id TEXT,
  original_date TEXT NOT NULL,
  exception_type TEXT NOT NULL CHECK (exception_type IN ('cancel', 'move', 'replace', 'add')),
  starts_at TEXT,
  ends_at TEXT,
  title TEXT,
  teacher TEXT,
  destination_space_id TEXT REFERENCES spaces(id) ON DELETE RESTRICT,
  reason TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK ((starts_at IS NULL AND ends_at IS NULL) OR (starts_at < ends_at))
);
CREATE INDEX IF NOT EXISTS idx_schedule_exceptions_space_date ON schedule_exceptions(space_id, original_date);

-- The shared Space Calendar is the authoritative time/occupancy projection.
CREATE TABLE IF NOT EXISTS calendar_entries (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE RESTRICT,
  type TEXT NOT NULL CHECK (type IN ('course', 'event', 'booking', 'closure')),
  title TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled', 'conflict', 'superseded')),
  source TEXT NOT NULL,
  source_id TEXT NOT NULL,
  source_revision TEXT,
  blocks_booking INTEGER NOT NULL DEFAULT 1 CHECK (blocks_booking IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (starts_at < ends_at),
  UNIQUE (space_id, source, source_id)
);
CREATE INDEX IF NOT EXISTS idx_calendar_space_time ON calendar_entries(space_id, starts_at, ends_at, status);
CREATE INDEX IF NOT EXISTS idx_calendar_blocking ON calendar_entries(space_id, status, blocks_booking, starts_at, ends_at);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  calendar_entry_id TEXT NOT NULL UNIQUE REFERENCES calendar_entries(id) ON DELETE RESTRICT,
  organizer_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  description TEXT,
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'campus', 'private')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  calendar_entry_id TEXT NOT NULL UNIQUE REFERENCES calendar_entries(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL UNIQUE,
  purpose TEXT,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled', 'conflict')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  cancelled_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_bookings_user_status ON bookings(user_id, status, created_at);

CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  hardware_model TEXT,
  firmware_version TEXT,
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'active', 'suspended', 'retired')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS device_bindings (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE RESTRICT,
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE RESTRICT,
  binding_revision INTEGER NOT NULL CHECK (binding_revision > 0),
  bound_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  revoked_at TEXT,
  revoked_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  revoke_reason TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_device_binding_one_space_per_device
  ON device_bindings(device_id) WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_device_binding_one_device_per_space
  ON device_bindings(space_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS device_credentials (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at TEXT,
  revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS device_status (
  device_id TEXT PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
  last_heartbeat_at TEXT,
  last_displayed_revision TEXT,
  last_error_code TEXT,
  last_error_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS firmware_releases (
  id TEXT PRIMARY KEY,
  version TEXT NOT NULL UNIQUE,
  hardware_model TEXT NOT NULL,
  object_key TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  signature TEXT NOT NULL,
  minimum_version TEXT,
  published_at TEXT,
  state TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'published', 'revoked'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('user', 'device', 'system')),
  actor_id TEXT,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  request_id TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (json_valid(metadata_json))
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_resource_time ON audit_logs(resource_type, resource_id, created_at);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  response_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at TEXT NOT NULL,
  CHECK (response_json IS NULL OR json_valid(response_json))
);
CREATE INDEX IF NOT EXISTS idx_idempotency_expiry ON idempotency_keys(expires_at);
