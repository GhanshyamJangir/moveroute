-- Additive, repeatable migration. Existing ride fares and settings are unchanged.
BEGIN;
SELECT pg_advisory_xact_lock(74300819);
ALTER TABLE rides ADD COLUMN IF NOT EXISTS search_radius_m INTEGER NOT NULL DEFAULT 0
  CHECK(search_radius_m BETWEEN 0 AND 4000 AND search_radius_m % 500=0);
ALTER TABLE rides ADD COLUMN IF NOT EXISTS search_slots INTEGER NOT NULL DEFAULT 0 CHECK(search_slots>=0);
ALTER TABLE ride_offers ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
ALTER TABLE ride_offers DROP CONSTRAINT IF EXISTS ride_offers_decision_check;
ALTER TABLE ride_offers ADD CONSTRAINT ride_offers_decision_check
  CHECK(decision IN ('offered','accepted','declined','expired','withdrawn'));
-- Preserve legacy in-flight offers; historic or cancelled requests cannot be accepted.
UPDATE ride_offers o SET expires_at=r.offer_expires_at
  FROM rides r WHERE o.ride_id=r.id AND o.decision='offered' AND o.expires_at IS NULL
  AND r.status='offered' AND r.captain_id=o.captain_id;
UPDATE ride_offers o SET decision='withdrawn'
  FROM rides r WHERE o.ride_id=r.id AND o.decision='offered'
  AND (r.status NOT IN ('searching','offered') OR o.expires_at IS NULL);
UPDATE rides r SET search_radius_m=500,search_slots=1
  WHERE r.status='offered' AND r.captain_id IS NOT NULL AND r.search_slots=0
    AND EXISTS(SELECT 1 FROM ride_offers o WHERE o.ride_id=r.id AND o.decision='offered');
CREATE INDEX IF NOT EXISTS ride_offers_open_captain_idx ON ride_offers(captain_id,expires_at)
  WHERE decision='offered';
COMMIT;
