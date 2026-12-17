BEGIN;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS suspended_until TIMESTAMPTZ;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS profile_language TEXT NOT NULL DEFAULT 'en';
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS drive_pass_until TIMESTAMPTZ;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS drive_pass_requested_at TIMESTAMPTZ;
ALTER TABLE parcels ADD COLUMN IF NOT EXISTS offer_expires_at TIMESTAMPTZ;
CREATE TABLE IF NOT EXISTS parcel_offers (
  parcel_id TEXT NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
  captain_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(parcel_id,captain_id)
);
CREATE INDEX IF NOT EXISTS parcel_offer_expiry_idx ON parcels(offer_expires_at) WHERE status='assigned' AND offer_expires_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS captain_faq_feedback (
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  helpful BOOLEAN NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(account_id,question_id)
);
COMMIT;
