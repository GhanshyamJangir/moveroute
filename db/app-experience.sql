-- In-app activity alerts + reciprocal post-completion reviews. Additive migration.
CREATE TABLE IF NOT EXISTS app_notifications (
  id UUID PRIMARY KEY,
  recipient_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  service TEXT NOT NULL CHECK(service IN ('rides','parcel','moves')),
  booking_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS app_notifications_unread_idx ON app_notifications(recipient_id,is_read,created_at DESC);
CREATE TABLE IF NOT EXISTS app_peer_reviews (
  service TEXT NOT NULL CHECK(service IN ('rides','parcel')),
  booking_id TEXT NOT NULL,
  reviewer_id UUID NOT NULL REFERENCES accounts(id),
  reviewed_id UUID NOT NULL REFERENCES accounts(id),
  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL DEFAULT '' CHECK(length(comment)<=400),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(service,booking_id,reviewer_id)
);
