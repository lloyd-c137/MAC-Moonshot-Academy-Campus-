-- Preserve the source document's week parity basis and source validity window.
-- Without these fields stored rules cannot be deterministically expanded later.
ALTER TABLE schedule_sources ADD COLUMN valid_from TEXT;
ALTER TABLE schedule_sources ADD COLUMN valid_through TEXT;
ALTER TABLE schedule_sources ADD COLUMN week_anchor TEXT;
ALTER TABLE schedule_sources ADD COLUMN anchor_week_pattern TEXT CHECK (anchor_week_pattern IS NULL OR anchor_week_pattern IN ('odd', 'even'));
