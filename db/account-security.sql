-- MoveRoute: password reset challenges and best-effort native device-role binding.
CREATE TABLE IF NOT EXISTS password_reset_challenges (
  id UUID PRIMARY KEY,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  otp_hash TEXT NOT NULL,
  otp_salt TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS password_reset_expiry ON password_reset_challenges(expires_at);
CREATE INDEX IF NOT EXISTS password_reset_account ON password_reset_challenges(account_id);
CREATE TABLE IF NOT EXISTS native_device_role_locks (
  device_hash TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('customer','picker')),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS native_device_role_account ON native_device_role_locks(account_id);
