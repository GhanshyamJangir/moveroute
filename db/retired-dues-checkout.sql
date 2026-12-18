BEGIN;
ALTER TABLE razorpay_orders ADD COLUMN IF NOT EXISTS retired_at TIMESTAMPTZ;
DROP INDEX IF EXISTS razorpay_pending_captain_order_idx;
CREATE UNIQUE INDEX razorpay_pending_captain_order_idx ON razorpay_orders(payer_id,purpose)
  WHERE captured_at IS NULL AND retired_at IS NULL AND purpose IN ('daily_pass','parcel_pass','commission_due');
COMMIT;
