ALTER TABLE device_status ADD COLUMN last_ota_version TEXT;
ALTER TABLE device_status ADD COLUMN last_ota_result TEXT CHECK (last_ota_result IS NULL OR last_ota_result IN ('installed', 'failed', 'rolled_back'));
ALTER TABLE device_status ADD COLUMN last_ota_error TEXT;
ALTER TABLE device_status ADD COLUMN last_ota_at TEXT;
