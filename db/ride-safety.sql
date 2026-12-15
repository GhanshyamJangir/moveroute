-- Expiring, revocable trip tracking links. Never store tokens in plaintext.
CREATE TABLE IF NOT EXISTS ride_share_links(
 token_hash TEXT PRIMARY KEY,
 ride_id TEXT NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
 created_by UUID NOT NULL REFERENCES accounts(id),
 expires_at TIMESTAMPTZ NOT NULL,
 revoked_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ride_share_expiry_idx ON ride_share_links(expires_at);
CREATE TABLE IF NOT EXISTS ride_sos_alerts(
 id UUID PRIMARY KEY,
 ride_id TEXT NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
 actor_id UUID NOT NULL REFERENCES accounts(id),
 latitude DOUBLE PRECISION,
 longitude DOUBLE PRECISION,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ride_sos_recent_idx ON ride_sos_alerts(ride_id,actor_id,created_at DESC);
