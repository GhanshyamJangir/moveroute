BEGIN;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS parcel_pass_until TIMESTAMPTZ;
ALTER TABLE rides ADD COLUMN IF NOT EXISTS base_commission INTEGER;
ALTER TABLE parcels ADD COLUMN IF NOT EXISTS base_commission INTEGER;
ALTER TABLE ride_settings ALTER COLUMN commission_pct SET DEFAULT 20;
UPDATE ride_settings SET commission_pct=20 WHERE id=1 AND commission_pct=15;
CREATE TABLE IF NOT EXISTS captain_ledger (
  id BIGSERIAL PRIMARY KEY,
  captain_id UUID NOT NULL REFERENCES accounts(id),
  reference TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('ride_commission','parcel_commission','online_ride_earnings','daily_pass','parcel_pass','dues_payment','payment_refund')),
  amount_paise BIGINT NOT NULL CHECK(amount_paise<>0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(captain_id,reference,kind)
);
CREATE INDEX IF NOT EXISTS captain_ledger_account_idx ON captain_ledger(captain_id,id DESC);
CREATE TABLE IF NOT EXISTS razorpay_orders (
  id TEXT PRIMARY KEY,
  payer_id UUID NOT NULL REFERENCES accounts(id),
  captain_id UUID NOT NULL REFERENCES accounts(id),
  purpose TEXT NOT NULL CHECK(purpose IN ('daily_pass','parcel_pass','commission_due','ride_fare')),
  ride_id TEXT,
  amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
  payment_id TEXT UNIQUE,
  captured_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((purpose='ride_fare') = (ride_id IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS razorpay_ride_order_idx ON razorpay_orders(ride_id) WHERE purpose='ride_fare';
CREATE UNIQUE INDEX IF NOT EXISTS razorpay_pending_captain_order_idx ON razorpay_orders(payer_id,purpose)
  WHERE captured_at IS NULL AND purpose IN ('daily_pass','parcel_pass','commission_due');
CREATE TABLE IF NOT EXISTS razorpay_refunds (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES razorpay_orders(id),
  amount_paise INTEGER NOT NULL CHECK(amount_paise>0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE rides DROP CONSTRAINT IF EXISTS rides_payment_method_check;
ALTER TABLE rides ADD CONSTRAINT rides_payment_method_check CHECK(payment_method IN ('cash','upi','razorpay'));
COMMIT;
