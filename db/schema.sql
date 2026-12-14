CREATE TABLE IF NOT EXISTS accounts (
    id UUID PRIMARY KEY,
    role TEXT NOT NULL CHECK (role IN ('admin', 'customer', 'picker')),
    status TEXT NOT NULL CHECK (status IN ('active', 'pending', 'disabled')),
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL,
    city TEXT,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS accounts_role_mobile ON accounts(role, phone) WHERE phone <> '';

CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_account ON sessions(account_id);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS request_limits (
    throttle_key TEXT PRIMARY KEY,
    hits INTEGER NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS request_limits_expiry ON request_limits(expires_at);

CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    customer_id UUID NOT NULL REFERENCES accounts(id),
    picker_id UUID REFERENCES accounts(id),
    pickup TEXT NOT NULL,
    destination TEXT NOT NULL,
    move_date TEXT NOT NULL,
    home_size TEXT NOT NULL,
    survey_type TEXT NOT NULL CHECK (survey_type IN ('Video','On-site')),
    survey_date TEXT NOT NULL,
    survey_slot TEXT NOT NULL,
    estimate_low INTEGER,
    estimate_high INTEGER,
    quote INTEGER CHECK (quote > 0),
    status TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bookings_customer ON bookings(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS bookings_picker ON bookings(picker_id, move_date);

CREATE TABLE IF NOT EXISTS booking_events (
    id UUID PRIMARY KEY,
    booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    status TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(booking_id, version)
);

-- Add required picker identity and vehicle document fields to existing databases.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS vehicle_no TEXT;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS aadhaar_no TEXT;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS aadhaar_front BYTEA;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS aadhaar_front_type TEXT;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS aadhaar_back BYTEA;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS aadhaar_back_type TEXT;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS vehicle_rc BYTEA;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS vehicle_rc_type TEXT;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS live_photo BYTEA;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS live_photo_type TEXT;

ALTER TABLE accounts ADD COLUMN IF NOT EXISTS driving_license BYTEA;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS driving_license_type TEXT;

ALTER TABLE accounts ADD COLUMN IF NOT EXISTS vehicle_type TEXT;
