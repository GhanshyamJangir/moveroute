-- One-time migration. Runner owns BEGIN/COMMIT and verifies the checksum.
CREATE SCHEMA ridego;
REVOKE ALL ON SCHEMA ridego FROM PUBLIC;
CREATE TABLE ridego.version_log(
 version integer PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE ridego.profile(
 account_id uuid PRIMARY KEY REFERENCES public.accounts(id) ON DELETE CASCADE,
 verified_phone text CHECK(verified_phone ~ '^[6-9][0-9]{9}$'),
 verified_at timestamptz, language text CHECK(language IN ('hi','en')),
 CHECK((verified_phone IS NULL)=(verified_at IS NULL))
);
-- Only keyed digests. The application secret never belongs in this database.
CREATE TABLE ridego.challenges(
 id uuid PRIMARY KEY, purpose text NOT NULL CHECK(purpose IN ('register','login','ride')),
 phone text CHECK(phone ~ '^[6-9][0-9]{9}$'), panel text CHECK(panel IN ('customer','picker')),
 ride_id text REFERENCES public.rides(id) ON DELETE CASCADE,
 digest bytea NOT NULL CHECK(octet_length(digest)=32),
 attempts smallint NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
 issued_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
 consumed_at timestamptz, revoked_at timestamptz,
 CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '30 minutes'),
 CHECK(consumed_at IS NULL OR (consumed_at>=issued_at AND consumed_at<expires_at AND attempts<5 AND revoked_at IS NULL)),
 CHECK((purpose='ride' AND ride_id IS NOT NULL AND phone IS NULL AND panel IS NULL)
 OR (purpose<>'ride' AND ride_id IS NULL AND phone IS NOT NULL AND panel IS NOT NULL))
);
CREATE UNIQUE INDEX active_ride_code ON ridego.challenges(ride_id) WHERE consumed_at IS NULL AND revoked_at IS NULL;
CREATE UNIQUE INDEX active_phone_code ON ridego.challenges(phone,panel,purpose) WHERE consumed_at IS NULL AND revoked_at IS NULL;
CREATE INDEX challenge_cleanup ON ridego.challenges(expires_at);
CREATE TABLE ridego.bikes(
 id uuid PRIMARY KEY, captain_id uuid NOT NULL REFERENCES public.accounts(id),
 registration text NOT NULL UNIQUE CHECK(registration ~ '^[A-Z0-9]{6,15}$'),
 model text NOT NULL CHECK(btrim(model)<>''), active boolean NOT NULL DEFAULT false,
 UNIQUE(id,captain_id)
);
CREATE UNIQUE INDEX one_active_bike ON ridego.bikes(captain_id) WHERE active;
CREATE TABLE ridego.documents(
 id uuid PRIMARY KEY, captain_id uuid NOT NULL REFERENCES public.accounts(id), bike_id uuid,
 FOREIGN KEY(bike_id,captain_id) REFERENCES ridego.bikes(id,captain_id),
 kind text NOT NULL CHECK(kind IN ('dl','rc','insurance','identity')),
 CHECK((kind IN ('rc','insurance'))=(bike_id IS NOT NULL)),
 object_key text NOT NULL CHECK(btrim(object_key)<>'' AND object_key NOT LIKE '%://%'),
 expires_on date, submitted_at timestamptz NOT NULL DEFAULT now(),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected')),
 reviewer uuid REFERENCES public.accounts(id), reviewed_at timestamptz, reason text,
 CHECK((state='pending' AND reviewer IS NULL AND reviewed_at IS NULL) OR
 (state<>'pending' AND reviewer IS NOT NULL AND reviewed_at IS NOT NULL AND reviewer<>captain_id)),
 CHECK(state<>'rejected' OR coalesce(btrim(reason),'')<>''),
 CHECK(state<>'approved' OR kind='identity' OR expires_on IS NOT NULL)
);
CREATE INDEX kyc_queue ON ridego.documents(state,captain_id,submitted_at DESC);
CREATE TABLE ridego.fares(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 effective_at timestamptz UNIQUE NOT NULL, admin_id uuid NOT NULL REFERENCES public.accounts(id),
 base_paise integer NOT NULL CHECK(base_paise>0), per_km_paise integer NOT NULL CHECK(per_km_paise>0),
 min_paise integer NOT NULL CHECK(min_paise>0), included_m integer NOT NULL CHECK(included_m>=0),
 free_wait_sec integer NOT NULL CHECK(free_wait_sec>=0), wait_per_min_paise integer NOT NULL CHECK(wait_per_min_paise>=0),
 cancellation_bps integer NOT NULL CHECK(cancellation_bps BETWEEN 0 AND 10000),
 cancellation_cap_paise integer NOT NULL CHECK(cancellation_cap_paise>=0),
 commission_bps integer NOT NULL CHECK(commission_bps BETWEEN 0 AND 10000)
);
CREATE TABLE ridego.quotes(
 ride_id text PRIMARY KEY REFERENCES public.rides(id), fare_id bigint NOT NULL REFERENCES ridego.fares(id),
 distance_m integer NOT NULL CHECK(distance_m>0), quoted_paise bigint NOT NULL CHECK(quoted_paise>0)
);
CREATE TABLE ridego.audit(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, admin_id uuid NOT NULL REFERENCES public.accounts(id),
 action text NOT NULL, target text NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE ridego.cash_receipts(
 receipt text PRIMARY KEY CHECK(receipt ~ '^[A-Z0-9_-]{4,64}$'), captain_id uuid NOT NULL REFERENCES public.accounts(id),
 admin_id uuid NOT NULL REFERENCES public.accounts(id), amount_paise bigint NOT NULL CHECK(amount_paise>0),
 received_at timestamptz NOT NULL DEFAULT now(), remark text CHECK(length(remark)<=500)
);
CREATE INDEX receipt_history ON ridego.cash_receipts(captain_id,received_at DESC);
CREATE FUNCTION ridego.validate_roles() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME IN ('documents','bikes','cash_receipts') THEN
  IF NOT EXISTS(SELECT 1 FROM public.accounts WHERE id=NEW.captain_id AND role='picker') THEN RAISE EXCEPTION 'Captain required'; END IF;
 END IF;
 IF TG_TABLE_NAME='documents' THEN
  IF NEW.reviewer IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.accounts WHERE id=NEW.reviewer AND role='admin' AND status='active') THEN RAISE EXCEPTION 'Admin reviewer required'; END IF;
  IF NEW.state='approved' AND NEW.expires_on<CURRENT_DATE THEN RAISE EXCEPTION 'Expired document'; END IF;
 ELSIF TG_TABLE_NAME<>'bikes' THEN
  IF NOT EXISTS(SELECT 1 FROM public.accounts WHERE id=NEW.admin_id AND role='admin' AND status='active') THEN RAISE EXCEPTION 'Active admin required'; END IF;
 END IF;
 RETURN NEW;
END $$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['documents','bikes','cash_receipts','fares','audit'] LOOP
 EXECUTE format('CREATE TRIGGER validate_roles BEFORE INSERT OR UPDATE ON ridego.%I FOR EACH ROW EXECUTE FUNCTION ridego.validate_roles()',t);
 END LOOP;
END $$;
-- Account-level receipt against existing net debt. Never re-debit ride commission.
CREATE FUNCTION ridego.record_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE due numeric;
BEGIN
 PERFORM 1 FROM public.accounts WHERE id=NEW.captain_id FOR UPDATE;
 SELECT -coalesce(sum(amount_paise),0) INTO due FROM public.captain_ledger WHERE captain_id=NEW.captain_id;
 IF NEW.amount_paise>due THEN RAISE EXCEPTION 'Amount exceeds outstanding debt'; END IF;
 INSERT INTO public.captain_ledger(captain_id,reference,kind,amount_paise)
 VALUES(NEW.captain_id,'RG-CASH-'||NEW.receipt,'dues_payment',NEW.amount_paise);
 INSERT INTO ridego.audit(admin_id,action,target) VALUES(NEW.admin_id,'cash_received',NEW.receipt);
 RETURN NEW;
END $$;
CREATE TRIGGER post_receipt AFTER INSERT ON ridego.cash_receipts FOR EACH ROW EXECUTE FUNCTION ridego.record_receipt();
CREATE FUNCTION ridego.immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Append-only record'; END $$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['cash_receipts','fares','audit','quotes'] LOOP
 EXECUTE format('CREATE TRIGGER protect_history BEFORE UPDATE OR DELETE ON ridego.%I FOR EACH ROW EXECUTE FUNCTION ridego.immutable()',t);
 END LOOP;
END $$;
CREATE VIEW ridego.cash_rides AS
 SELECT id AS ride_id,captain_id,paid_at,round(coalesce(revised_fare,fare)*100)::bigint+coalesce(wait_fee_paise,0) AS total_paise,
 round(commission*100)::bigint AS commission_paise FROM public.rides
 WHERE vehicle_type='bike' AND status='completed' AND payment_method='cash' AND payment_status='collected';
CREATE VIEW ridego.balances AS SELECT captain_id,sum(amount_paise) AS net_paise,
 greatest(0,-sum(amount_paise)) AS due_paise FROM public.captain_ledger GROUP BY captain_id;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA ridego FROM PUBLIC;
