BEGIN;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS captain_gps_accuracy_m DOUBLE PRECISION;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS captain_gps_measured_at TIMESTAMPTZ;
ALTER TABLE rides ADD COLUMN IF NOT EXISTS drop_confirmation_id UUID;
ALTER TABLE rides ADD COLUMN IF NOT EXISTS drop_confirmation_expires_at TIMESTAMPTZ;
ALTER TABLE rides ADD COLUMN IF NOT EXISTS drop_confirmation_declined_at TIMESTAMPTZ;
ALTER TABLE captain_bank_accounts ADD COLUMN IF NOT EXISTS validation_id TEXT;
ALTER TABLE captain_bank_accounts ADD COLUMN IF NOT EXISTS validation_status TEXT
  CHECK(validation_status IN ('submitting','pending','manual_review','verified'));
ALTER TABLE captain_bank_accounts ADD COLUMN IF NOT EXISTS validation_attempted_at TIMESTAMPTZ;
COMMIT;
