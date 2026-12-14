-- Independent parcel subsystem: does not alter existing house-move records.
CREATE TABLE IF NOT EXISTS parcel_settings (
    id INTEGER PRIMARY KEY DEFAULT 1 CHECK(id=1),
    base_fare INTEGER NOT NULL DEFAULT 59 CHECK(base_fare BETWEEN 1 AND 10000),
    included_km INTEGER NOT NULL DEFAULT 2 CHECK(included_km BETWEEN 1 AND 20),
    per_km INTEGER NOT NULL DEFAULT 12 CHECK(per_km BETWEEN 1 AND 1000),
    medium_surcharge INTEGER NOT NULL DEFAULT 15 CHECK(medium_surcharge BETWEEN 0 AND 10000),
    priority_surcharge INTEGER NOT NULL DEFAULT 20 CHECK(priority_surcharge BETWEEN 0 AND 10000),
    bike_surcharge INTEGER NOT NULL DEFAULT 0 CHECK(bike_surcharge BETWEEN 0 AND 10000),
    auto_surcharge INTEGER NOT NULL DEFAULT 20 CHECK(auto_surcharge BETWEEN 0 AND 10000),
    tuktuk_surcharge INTEGER NOT NULL DEFAULT 15 CHECK(tuktuk_surcharge BETWEEN 0 AND 10000),
    mini_truck_surcharge INTEGER NOT NULL DEFAULT 80 CHECK(mini_truck_surcharge BETWEEN 0 AND 10000),
    big_truck_surcharge INTEGER NOT NULL DEFAULT 150 CHECK(big_truck_surcharge BETWEEN 0 AND 10000),
    commission_pct INTEGER NOT NULL DEFAULT 20 CHECK(commission_pct BETWEEN 0 AND 100),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO parcel_settings(id) VALUES (1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS parcels (
    id TEXT PRIMARY KEY,
    customer_id UUID NOT NULL REFERENCES accounts(id),
    captain_id UUID REFERENCES accounts(id),
    pickup_address TEXT NOT NULL,
    drop_address TEXT NOT NULL,
    pickup_lat DOUBLE PRECISION,
    pickup_lng DOUBLE PRECISION,
    drop_lat DOUBLE PRECISION,
    drop_lng DOUBLE PRECISION,
    distance_km NUMERIC(7,2) NOT NULL CHECK (distance_km>0 AND distance_km<=100),
    weight_kg NUMERIC(5,2) NOT NULL CHECK(weight_kg>0 AND weight_kg<=10),
    description TEXT NOT NULL,
    receiver_name TEXT NOT NULL,
    receiver_phone TEXT NOT NULL,
    vehicle_type TEXT NOT NULL DEFAULT 'bike' CHECK(vehicle_type IN ('bike','auto','tuktuk','mini_truck','big_truck')),
    priority BOOLEAN NOT NULL DEFAULT false,
    fare INTEGER NOT NULL CHECK (fare>0),
    commission INTEGER NOT NULL CHECK (commission>=0),
    status TEXT NOT NULL CHECK(status IN ('requested','assigned','accepted','picked_up','in_transit','delivered','cancelled','disputed')),
    pickup_code_encrypted TEXT NOT NULL,
    delivery_code_encrypted TEXT NOT NULL,
    code_attempts INTEGER NOT NULL DEFAULT 0,
    captain_lat DOUBLE PRECISION,
    captain_lng DOUBLE PRECISION,
    location_updated_at TIMESTAMPTZ,
    cancelled_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS parcels_customer_idx ON parcels(customer_id,created_at DESC);
CREATE INDEX IF NOT EXISTS parcels_captain_idx ON parcels(captain_id,created_at DESC);
CREATE INDEX IF NOT EXISTS parcels_status_idx ON parcels(status,created_at DESC);
CREATE TABLE IF NOT EXISTS parcel_events (
    id UUID PRIMARY KEY,
    parcel_id TEXT NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
    actor_id UUID REFERENCES accounts(id),
    status TEXT NOT NULL,
    detail TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS parcel_events_idx ON parcel_events(parcel_id,created_at);
CREATE TABLE IF NOT EXISTS parcel_notifications (
    id UUID PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    parcel_id TEXT REFERENCES parcels(id) ON DELETE CASCADE,
    message TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS parcel_notifications_idx ON parcel_notifications(account_id,created_at DESC);
CREATE TABLE IF NOT EXISTS parcel_messages (
    id UUID PRIMARY KEY,
    parcel_id TEXT NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES accounts(id),
    message TEXT NOT NULL CHECK(length(message)<=1000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS parcel_messages_idx ON parcel_messages(parcel_id,created_at);
CREATE TABLE IF NOT EXISTS parcel_reviews (
    parcel_id TEXT PRIMARY KEY REFERENCES parcels(id) ON DELETE CASCADE,
    customer_id UUID NOT NULL REFERENCES accounts(id),
    captain_id UUID NOT NULL REFERENCES accounts(id),
    rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS parcel_disputes (
    id UUID PRIMARY KEY,
    parcel_id TEXT NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
    opened_by UUID NOT NULL REFERENCES accounts(id),
    reason TEXT NOT NULL,
    resolution TEXT,
    status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at TIMESTAMPTZ
);

ALTER TABLE parcel_settings ADD COLUMN IF NOT EXISTS bike_surcharge INTEGER NOT NULL DEFAULT 0 CHECK(bike_surcharge BETWEEN 0 AND 10000);
ALTER TABLE parcel_settings ADD COLUMN IF NOT EXISTS auto_surcharge INTEGER NOT NULL DEFAULT 20 CHECK(auto_surcharge BETWEEN 0 AND 10000);
ALTER TABLE parcel_settings ADD COLUMN IF NOT EXISTS tuktuk_surcharge INTEGER NOT NULL DEFAULT 15 CHECK(tuktuk_surcharge BETWEEN 0 AND 10000);
ALTER TABLE parcel_settings ADD COLUMN IF NOT EXISTS mini_truck_surcharge INTEGER NOT NULL DEFAULT 80 CHECK(mini_truck_surcharge BETWEEN 0 AND 10000);
ALTER TABLE parcel_settings ADD COLUMN IF NOT EXISTS big_truck_surcharge INTEGER NOT NULL DEFAULT 150 CHECK(big_truck_surcharge BETWEEN 0 AND 10000);
ALTER TABLE parcels ADD COLUMN IF NOT EXISTS vehicle_type TEXT NOT NULL DEFAULT 'bike';
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS vehicle_type TEXT;
UPDATE accounts SET vehicle_type='bike' WHERE role='picker' AND vehicle_type IS NULL;

-- Code-only Captain availability. Existing approved Captains remain offline until they opt in.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS captain_online BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS captain_lat DOUBLE PRECISION;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS captain_lng DOUBLE PRECISION;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS captain_location_at TIMESTAMPTZ;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS captain_online_at TIMESTAMPTZ;
