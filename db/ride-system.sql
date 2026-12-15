-- Passenger rides module. Does not alter house moves or parcel bookings.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS vehicle_type TEXT;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS captain_online BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS captain_online_at TIMESTAMPTZ;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS captain_lat DOUBLE PRECISION;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS captain_lng DOUBLE PRECISION;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS captain_location_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS ride_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id=1),
  bike_base INTEGER NOT NULL DEFAULT 35 CHECK (bike_base BETWEEN 1 AND 10000),
  bike_per_km INTEGER NOT NULL DEFAULT 10 CHECK (bike_per_km BETWEEN 1 AND 2000),
  auto_base INTEGER NOT NULL DEFAULT 55 CHECK (auto_base BETWEEN 1 AND 10000),
  auto_per_km INTEGER NOT NULL DEFAULT 14 CHECK (auto_per_km BETWEEN 1 AND 2000),
  cab_base INTEGER NOT NULL DEFAULT 90 CHECK (cab_base BETWEEN 1 AND 10000),
  cab_per_km INTEGER NOT NULL DEFAULT 20 CHECK (cab_per_km BETWEEN 1 AND 2000),
  included_km INTEGER NOT NULL DEFAULT 3 CHECK (included_km BETWEEN 0 AND 20),
  bike_minimum INTEGER NOT NULL DEFAULT 45 CHECK (bike_minimum BETWEEN 1 AND 10000),
  auto_minimum INTEGER NOT NULL DEFAULT 69 CHECK (auto_minimum BETWEEN 1 AND 10000),
  cab_minimum INTEGER NOT NULL DEFAULT 110 CHECK (cab_minimum BETWEEN 1 AND 10000),
  cancel_free_grace_seconds INTEGER NOT NULL DEFAULT 120 CHECK (cancel_free_grace_seconds BETWEEN 0 AND 600),
  cancel_percent INTEGER NOT NULL DEFAULT 10 CHECK (cancel_percent BETWEEN 0 AND 10),
  cancel_fee_cap INTEGER NOT NULL DEFAULT 100 CHECK (cancel_fee_cap BETWEEN 0 AND 100),
  commission_pct INTEGER NOT NULL DEFAULT 15 CHECK (commission_pct BETWEEN 0 AND 100),
  max_search_km INTEGER NOT NULL DEFAULT 10 CHECK (max_search_km BETWEEN 1 AND 100),
  offer_seconds INTEGER NOT NULL DEFAULT 45 CHECK (offer_seconds BETWEEN 20 AND 180),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO ride_settings(id) VALUES(1) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS rides (
  id TEXT PRIMARY KEY,
  customer_id UUID NOT NULL REFERENCES accounts(id),
  captain_id UUID REFERENCES accounts(id),
  vehicle_type TEXT NOT NULL CHECK(vehicle_type IN ('bike','auto','cab')),
  pickup_address TEXT NOT NULL,
  drop_address TEXT NOT NULL,
  pickup_lat DOUBLE PRECISION NOT NULL CHECK(pickup_lat BETWEEN -90 AND 90),
  pickup_lng DOUBLE PRECISION NOT NULL CHECK(pickup_lng BETWEEN -180 AND 180),
  distance_km NUMERIC(7,2) NOT NULL CHECK(distance_km > 0 AND distance_km <= 100),
  fare INTEGER NOT NULL CHECK(fare > 0),
  commission INTEGER NOT NULL CHECK(commission >= 0),
  status TEXT NOT NULL CHECK(status IN ('searching','offered','accepted','arrived','in_progress','completed','cancelled')),
  payment_method TEXT CHECK(payment_method IN ('cash','upi')),
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK(payment_status IN ('pending','collected')),
  paid_at TIMESTAMPTZ,
  pickup_code_encrypted TEXT NOT NULL,
  code_attempts INTEGER NOT NULL DEFAULT 0,
  offer_expires_at TIMESTAMPTZ,
  cancelled_reason TEXT,
  cancellation_fee INTEGER NOT NULL DEFAULT 0 CHECK(cancellation_fee BETWEEN 0 AND 100),
  cancellation_fee_status TEXT NOT NULL DEFAULT 'none' CHECK(cancellation_fee_status IN ('none','provisional','waived')),
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rides_customer_idx ON rides(customer_id,created_at DESC);
CREATE INDEX IF NOT EXISTS rides_captain_idx ON rides(captain_id,created_at DESC);
CREATE INDEX IF NOT EXISTS rides_status_idx ON rides(status,created_at DESC);

CREATE TABLE IF NOT EXISTS ride_offers (
  ride_id TEXT NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  captain_id UUID NOT NULL REFERENCES accounts(id),
  offered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decision TEXT NOT NULL DEFAULT 'offered' CHECK(decision IN ('offered','accepted','declined','expired')),
  PRIMARY KEY(ride_id,captain_id)
);
CREATE TABLE IF NOT EXISTS ride_events (
  id UUID PRIMARY KEY,
  ride_id TEXT NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES accounts(id),
  status TEXT NOT NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ride_events_idx ON ride_events(ride_id,created_at);
CREATE TABLE IF NOT EXISTS ride_reviews (
  ride_id TEXT PRIMARY KEY REFERENCES rides(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES accounts(id),
  captain_id UUID NOT NULL REFERENCES accounts(id),
  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ride_support (
  id UUID PRIMARY KEY,
  ride_id TEXT NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES accounts(id),
  message TEXT NOT NULL CHECK(length(message) BETWEEN 1 AND 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Safe additive migration for existing live databases.
ALTER TABLE ride_settings ADD COLUMN IF NOT EXISTS bike_minimum INTEGER NOT NULL DEFAULT 45 CHECK (bike_minimum BETWEEN 1 AND 10000);
ALTER TABLE ride_settings ADD COLUMN IF NOT EXISTS auto_minimum INTEGER NOT NULL DEFAULT 69 CHECK (auto_minimum BETWEEN 1 AND 10000);
ALTER TABLE ride_settings ADD COLUMN IF NOT EXISTS cab_minimum INTEGER NOT NULL DEFAULT 110 CHECK (cab_minimum BETWEEN 1 AND 10000);
ALTER TABLE ride_settings ADD COLUMN IF NOT EXISTS cancel_free_grace_seconds INTEGER NOT NULL DEFAULT 120 CHECK (cancel_free_grace_seconds BETWEEN 0 AND 600);
ALTER TABLE ride_settings ADD COLUMN IF NOT EXISTS cancel_percent INTEGER NOT NULL DEFAULT 10 CHECK (cancel_percent BETWEEN 0 AND 10);
ALTER TABLE ride_settings ADD COLUMN IF NOT EXISTS cancel_fee_cap INTEGER NOT NULL DEFAULT 100 CHECK (cancel_fee_cap BETWEEN 0 AND 100);
ALTER TABLE rides ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ;
ALTER TABLE rides ADD COLUMN IF NOT EXISTS cancellation_fee INTEGER NOT NULL DEFAULT 0 CHECK (cancellation_fee BETWEEN 0 AND 100);
ALTER TABLE rides ADD COLUMN IF NOT EXISTS cancellation_fee_status TEXT NOT NULL DEFAULT 'none' CHECK (cancellation_fee_status IN ('none','provisional','waived'));
-- Intentionally preserve any existing custom included_km value. Admin can set it to 3 in Pricing.

-- Cash/direct UPI record (Captain confirmation, not a payment gateway).
ALTER TABLE rides ADD COLUMN IF NOT EXISTS payment_method TEXT;
ALTER TABLE rides ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE rides ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
