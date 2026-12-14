-- Rate-limit the isolated staging-only test identity endpoint without storing raw IP addresses.
CREATE TABLE IF NOT EXISTS staging_auth_attempts (
  bucket_hash TEXT PRIMARY KEY,
  window_started_at TEXT NOT NULL,
  attempt_count INTEGER NOT NULL CHECK (attempt_count >= 0),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
