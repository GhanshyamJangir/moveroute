BEGIN;
-- Preserve every existing value. Only rides (not parcel or moves) need paise precision.
ALTER TABLE rides
  ALTER COLUMN fare TYPE NUMERIC(12,2),
  ALTER COLUMN revised_fare TYPE NUMERIC(12,2),
  ALTER COLUMN commission TYPE NUMERIC(12,2),
  ALTER COLUMN base_commission TYPE NUMERIC(12,2);
ALTER TABLE rides ADD COLUMN IF NOT EXISTS night_surcharge_paise INTEGER NOT NULL DEFAULT 0
  CHECK(night_surcharge_paise>=0);
COMMIT;
