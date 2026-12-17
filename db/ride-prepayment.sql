BEGIN;
ALTER TABLE rides DROP CONSTRAINT IF EXISTS rides_status_check;
ALTER TABLE rides ADD CONSTRAINT rides_status_check CHECK(status IN ('awaiting_payment','scheduled','searching','offered','accepted','arrived','in_progress','completed','cancelled'));
ALTER TABLE rides DROP CONSTRAINT IF EXISTS rides_payment_preference_check;
ALTER TABLE rides ADD CONSTRAINT rides_payment_preference_check CHECK(payment_preference IN ('cash','online_upi','wallet'));
ALTER TABLE rides DROP CONSTRAINT IF EXISTS rides_payment_method_check;
ALTER TABLE rides ADD CONSTRAINT rides_payment_method_check CHECK(payment_method IN ('cash','upi','razorpay','wallet'));

-- Existing orders keep their IDs and purpose. The old unnamed table check ties ride_id to ride_fare only.
DO $$
DECLARE constraint_name text;
BEGIN
  FOR constraint_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid='razorpay_orders'::regclass AND contype='c'
      AND conkey @> ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid='razorpay_orders'::regclass AND attname='purpose')]
  LOOP
    EXECUTE format('ALTER TABLE razorpay_orders DROP CONSTRAINT %I', constraint_name);
  END LOOP;
END $$;
ALTER TABLE razorpay_orders ALTER COLUMN captain_id DROP NOT NULL;
ALTER TABLE razorpay_orders ADD CONSTRAINT razorpay_orders_purpose_check
  CHECK(purpose IN ('daily_pass','parcel_pass','commission_due','ride_fare','ride_prepaid','wallet_topup'));
ALTER TABLE razorpay_orders ADD CONSTRAINT razorpay_orders_links_check
  CHECK((purpose IN ('ride_fare','ride_prepaid'))=(ride_id IS NOT NULL)
    AND (purpose NOT IN ('ride_prepaid','wallet_topup'))=(captain_id IS NOT NULL));
CREATE UNIQUE INDEX IF NOT EXISTS razorpay_prepaid_ride_idx ON razorpay_orders(ride_id) WHERE purpose='ride_prepaid';
CREATE TABLE IF NOT EXISTS customer_wallet_ledger (
  customer_id UUID NOT NULL REFERENCES accounts(id),
  reference TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('topup','ride','ride_refund','topup_refund')),
  amount_paise BIGINT NOT NULL CHECK(amount_paise<>0),
  PRIMARY KEY(customer_id,reference,kind)
);
COMMIT;
