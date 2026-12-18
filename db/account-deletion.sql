CREATE TABLE IF NOT EXISTS account_deletion_requests (
    account_id UUID PRIMARY KEY REFERENCES accounts(id),
    requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at TIMESTAMPTZ
);
