ALTER TABLE firmware_releases ADD COLUMN byte_length INTEGER CHECK (byte_length IS NULL OR byte_length > 0);
ALTER TABLE firmware_releases ADD COLUMN signature_algorithm TEXT NOT NULL DEFAULT 'ed25519' CHECK (signature_algorithm IN ('ed25519'));
ALTER TABLE firmware_releases ADD COLUMN signing_key_id TEXT;
CREATE INDEX IF NOT EXISTS idx_firmware_release_target ON firmware_releases(hardware_model, state, published_at);
