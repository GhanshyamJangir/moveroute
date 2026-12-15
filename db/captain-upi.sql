-- Each Captain owns their UPI identity and uploaded QR. No public listing of payment details.
CREATE TABLE IF NOT EXISTS captain_payment_profiles (
  captain_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  upi_id text NOT NULL,
  qr_image bytea NOT NULL,
  qr_mime text NOT NULL CHECK (qr_mime IN ('image/png','image/jpeg','image/webp')),
  updated_at timestamptz NOT NULL DEFAULT now()
);
