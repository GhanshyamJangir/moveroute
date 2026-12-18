BEGIN;
ALTER TABLE captain_ledger DROP CONSTRAINT IF EXISTS captain_ledger_kind_check;
ALTER TABLE captain_ledger ADD CONSTRAINT captain_ledger_kind_check
  CHECK(kind IN ('ride_commission','parcel_commission','online_ride_earnings','daily_pass','parcel_pass',
    'dues_payment','payment_refund','bank_payout','bank_payout_reversal'));

CREATE TABLE IF NOT EXISTS captain_bank_accounts (
  captain_id UUID PRIMARY KEY REFERENCES accounts(id),
  holder TEXT NOT NULL,
  ifsc TEXT NOT NULL,
  last_four TEXT NOT NULL,
  encrypted_account TEXT NOT NULL,
  version UUID NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  verified_by UUID REFERENCES accounts(id),
  verified_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS main_payout_bank (
  id INTEGER PRIMARY KEY CHECK(id=1),
  label TEXT NOT NULL,
  last_four TEXT NOT NULL,
  updated_by UUID NOT NULL REFERENCES accounts(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS captain_earnings_settlements (
  ledger_id BIGINT PRIMARY KEY REFERENCES captain_ledger(id),
  bank_reference TEXT NOT NULL,
  confirmed_by UUID NOT NULL REFERENCES accounts(id),
  confirmed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS captain_payouts (
  id UUID PRIMARY KEY,
  captain_id UUID NOT NULL REFERENCES accounts(id),
  amount_paise BIGINT NOT NULL CHECK(amount_paise>0),
  status TEXT NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','approved','paid','rejected','reversed')),
  bank_version UUID NOT NULL,
  bank_holder TEXT NOT NULL,
  bank_ifsc TEXT NOT NULL,
  bank_last_four TEXT NOT NULL,
  source_label TEXT,
  source_last_four TEXT,
  utr TEXT UNIQUE,
  reversal_reference TEXT UNIQUE,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_by UUID REFERENCES accounts(id),
  paid_by UUID REFERENCES accounts(id),
  closed_by UUID REFERENCES accounts(id)
);
CREATE INDEX IF NOT EXISTS captain_payouts_history_idx ON captain_payouts(captain_id,created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS captain_payouts_open_idx ON captain_payouts(captain_id)
  WHERE status IN ('requested','approved');
COMMIT;
