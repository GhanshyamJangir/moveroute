-- New face photo per 24-hour window. Registration image is not a daily check.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS captain_live_check_at TIMESTAMPTZ;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS captain_live_check_photo BYTEA;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS captain_live_check_photo_type TEXT;
CREATE INDEX IF NOT EXISTS accounts_captain_live_check_due_idx ON accounts(captain_live_check_at) WHERE role='picker';
