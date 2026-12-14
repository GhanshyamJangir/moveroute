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
