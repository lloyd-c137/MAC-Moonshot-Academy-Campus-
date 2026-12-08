-- Per-space source sync diagnostics and an expiring distributed lease.
ALTER TABLE schedule_sources ADD COLUMN last_error_code TEXT;
ALTER TABLE schedule_sources ADD COLUMN last_error_at TEXT;
ALTER TABLE schedule_sources ADD COLUMN sync_lock_token TEXT;
ALTER TABLE schedule_sources ADD COLUMN sync_lock_until TEXT;
CREATE INDEX IF NOT EXISTS idx_schedule_sources_sync_due
  ON schedule_sources(type, mode, last_success_at, sync_lock_until);
