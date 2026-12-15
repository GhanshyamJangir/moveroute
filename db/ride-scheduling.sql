-- Safe additive scheduled ride support. Must run before deploying code.
ALTER TABLE rides ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ;
ALTER TABLE rides DROP CONSTRAINT IF EXISTS rides_status_check;
ALTER TABLE rides ADD CONSTRAINT rides_status_check CHECK(status IN ('scheduled','searching','offered','accepted','arrived','in_progress','completed','cancelled'));
CREATE INDEX IF NOT EXISTS rides_scheduled_due_idx ON rides(scheduled_at) WHERE status='scheduled';
