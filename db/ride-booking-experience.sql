BEGIN;
ALTER TABLE rides ADD COLUMN IF NOT EXISTS pickup_landmark TEXT
  CHECK (length(pickup_landmark) <= 120);
ALTER TABLE ride_support ADD COLUMN IF NOT EXISTS category TEXT
  CHECK (category IN ('Wrong pickup','Payment issue','Lost item','Trip dispute','Other'));
COMMIT;
