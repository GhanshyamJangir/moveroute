ALTER TABLE rides ADD COLUMN IF NOT EXISTS payment_preference TEXT NOT NULL DEFAULT 'cash'
  CHECK (payment_preference IN ('cash','online_upi'));
ALTER TABLE rides ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
