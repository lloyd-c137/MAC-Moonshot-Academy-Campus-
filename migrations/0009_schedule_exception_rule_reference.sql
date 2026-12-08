-- Preserve the recurring rule affected by cancel/move/replace exceptions.
ALTER TABLE schedule_exceptions ADD COLUMN rule_source_record_id TEXT;
CREATE INDEX IF NOT EXISTS idx_schedule_exceptions_rule ON schedule_exceptions(source_id, rule_source_record_id, original_date);
