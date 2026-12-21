ALTER TABLE public.accounts ADD COLUMN IF NOT EXISTS bike_insurance bytea, ADD COLUMN IF NOT EXISTS bike_insurance_type text;
ALTER TABLE public.ride_settings ADD COLUMN IF NOT EXISTS bike_wait_paise integer NOT NULL DEFAULT 150 CHECK(bike_wait_paise BETWEEN 0 AND 10000),
 ADD COLUMN IF NOT EXISTS bike_free_minutes integer NOT NULL DEFAULT 3 CHECK(bike_free_minutes BETWEEN 0 AND 60);
ALTER TABLE public.rides ADD COLUMN IF NOT EXISTS bike_wait_paise integer, ADD COLUMN IF NOT EXISTS bike_free_minutes integer;
ALTER TABLE public.ride_settings ADD COLUMN IF NOT EXISTS auto_wait_paise integer NOT NULL DEFAULT 300 CHECK(auto_wait_paise BETWEEN 0 AND 10000),
 ADD COLUMN IF NOT EXISTS auto_free_minutes integer NOT NULL DEFAULT 3 CHECK(auto_free_minutes BETWEEN 0 AND 60);
-- A ride keeps the selected rate in the original two snapshot columns.
DO $upgrade$
BEGIN
 IF to_regnamespace('ridego') IS NOT NULL THEN
  CREATE OR REPLACE VIEW ridego.cash_rides AS
  SELECT id AS ride_id,captain_id,paid_at,round(coalesce(revised_fare,fare)*100)::bigint+coalesce(wait_fee_paise,0) AS total_paise,
  round(commission*100)::bigint AS commission_paise, vehicle_type FROM public.rides
  WHERE vehicle_type IN ('bike','auto') AND status='completed' AND payment_method='cash' AND payment_status='collected';
 END IF;
END $upgrade$;
