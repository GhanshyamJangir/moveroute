-- Private Customer/Captain ride messages; requires the existing rides/accounts tables.
CREATE TABLE IF NOT EXISTS ride_peer_messages (
 id UUID PRIMARY KEY,
 ride_id TEXT NOT NULL,
 sender_id UUID NOT NULL,
 message VARCHAR(500) NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ride_peer_messages_by_ride ON ride_peer_messages(ride_id,created_at);
