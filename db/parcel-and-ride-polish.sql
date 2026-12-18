BEGIN;
ALTER TABLE parcels DROP CONSTRAINT IF EXISTS parcels_weight_kg_check;
ALTER TABLE parcels ADD CONSTRAINT parcels_weight_kg_check
  CHECK(weight_kg>0 AND weight_kg<=CASE WHEN vehicle_type='auto' THEN 30 ELSE 10 END);
ALTER TABLE ride_reviews ADD COLUMN IF NOT EXISTS feedback_tags TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE app_peer_reviews ADD COLUMN IF NOT EXISTS feedback_tags TEXT[] NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS ride_events_captain_cancel_idx ON ride_events(actor_id)
  WHERE status='searching';
COMMIT;
