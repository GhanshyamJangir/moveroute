BEGIN;

ALTER TABLE accounts ADD COLUMN IF NOT EXISTS captain_dues_due_at TIMESTAMPTZ;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS captain_dues_blocked_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS accounts_captain_dues_expiry_idx ON accounts(captain_dues_due_at)
WHERE captain_dues_blocked_at IS NULL AND captain_dues_due_at IS NOT NULL;

CREATE OR REPLACE FUNCTION captain_dues_allowed(blocked_at TIMESTAMPTZ, due_at TIMESTAMPTZ)
RETURNS BOOLEAN LANGUAGE SQL STABLE AS $$
  SELECT blocked_at IS NULL AND (due_at IS NULL OR due_at > now());
$$;

CREATE OR REPLACE FUNCTION refresh_captain_dues(captain UUID)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE
  balance_paise BIGINT;
  deadline TIMESTAMPTZ;
  blocked_at TIMESTAMPTZ;
BEGIN
  SELECT captain_dues_due_at, captain_dues_blocked_at INTO deadline, blocked_at
  FROM accounts WHERE id=captain AND role='picker' FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT COALESCE(sum(amount_paise), 0) INTO balance_paise
  FROM captain_ledger WHERE captain_id=captain;

  IF balance_paise >= 0 THEN
    IF deadline IS NOT NULL OR blocked_at IS NOT NULL THEN
      UPDATE accounts SET captain_dues_due_at=NULL, captain_dues_blocked_at=NULL,
        captain_online=CASE WHEN deadline<=now() THEN false ELSE captain_online END,
        captain_online_at=CASE WHEN deadline<=now() THEN NULL ELSE captain_online_at END
      WHERE id=captain;
    END IF;
  ELSIF blocked_at IS NOT NULL OR balance_paise < -20000 OR deadline <= now() THEN
    UPDATE accounts SET captain_dues_blocked_at=COALESCE(blocked_at, now()),
      captain_online=false, captain_online_at=NULL WHERE id=captain;
  ELSIF balance_paise < -15000 AND deadline IS NULL THEN
    UPDATE accounts SET captain_dues_due_at=now()+interval '72 hours' WHERE id=captain;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION apply_captain_dues_policy()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  PERFORM refresh_captain_dues(NEW.captain_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS captain_dues_policy ON captain_ledger;
CREATE TRIGGER captain_dues_policy AFTER INSERT ON captain_ledger
FOR EACH ROW EXECUTE FUNCTION apply_captain_dues_policy();

SELECT refresh_captain_dues(captain_id)
FROM (SELECT captain_id FROM captain_ledger GROUP BY captain_id HAVING sum(amount_paise)<0) AS outstanding
ORDER BY captain_id;

COMMIT;
