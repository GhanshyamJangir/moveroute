CREATE TABLE IF NOT EXISTS native_device_tokens (
  token TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'android',
  device_role TEXT NOT NULL CHECK (device_role IN ('customer','picker')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS native_device_tokens_account_idx ON native_device_tokens(account_id);
