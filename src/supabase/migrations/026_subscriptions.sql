-- =========================================================
-- MIGRATION 026: subscription plans, manual mobile-money payments
--
-- Everything the plans show (names, prices, limits, feature flags)
-- and the payee name / number lives in the database, so the admin
-- dashboard can change it without a code deploy.
--
-- Payment is manual: the subscriber pays to the admin's number,
-- sends the transaction ID, and an admin approves after checking
-- the statement. Safe to run more than once.
-- =========================================================

-- ---------- 1. plans ----------
CREATE TABLE IF NOT EXISTS public.subscription_plans (
    id                   TEXT PRIMARY KEY,
    name                 TEXT NOT NULL,
    tagline              TEXT NOT NULL DEFAULT '',
    monthly_price        INTEGER NOT NULL DEFAULT 0 CHECK (monthly_price >= 0),
    semester_price       INTEGER NOT NULL DEFAULT 0 CHECK (semester_price >= 0),
    -- NULL = use the platform default. 0 = no limit (same meaning as platform settings).
    products_limit       INTEGER,
    services_limit       INTEGER,
    events_limit         INTEGER,
    -- NULL = full history
    analytics_days       INTEGER,
    featured_slots       INTEGER NOT NULL DEFAULT 0,
    featured_event_slots INTEGER NOT NULL DEFAULT 0,
    guest_export         BOOLEAN NOT NULL DEFAULT FALSE,
    store_site           BOOLEAN NOT NULL DEFAULT FALSE,
    pro_badge            BOOLEAN NOT NULL DEFAULT FALSE,
    highlights           TEXT[] NOT NULL DEFAULT '{}',
    sort_order           INTEGER NOT NULL DEFAULT 0,
    is_active            BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.subscription_plans
    (id, name, tagline, monthly_price, semester_price, products_limit, services_limit, events_limit,
     analytics_days, featured_slots, featured_event_slots, guest_export, store_site, pro_badge, highlights, sort_order)
VALUES
    ('free', 'Free', 'Everything you need to buy and sell on campus.', 0, 0,
     NULL, NULL, NULL, 7, 0, 0, FALSE, FALSE, FALSE,
     ARRAY['Shop, order and message sellers', 'Current listing limits', 'Last 7 days of insights'], 1),
    ('basic', 'Basic', 'More room to grow your campus business.', 10000, 30000,
     NULL, 15, 3, NULL, 1, 1, TRUE, FALSE, FALSE,
     ARRAY['Higher service and event limits', 'Full insights history and best sellers', '1 featured slot a month', 'Guest list export'], 2),
    ('pro', 'Pro', 'The full MAK MART toolkit for serious sellers.', 25000, 70000,
     NULL, 25, 5, NULL, 4, 3, TRUE, TRUE, TRUE,
     ARRAY['Highest listing limits', 'Busiest hours and CSV export', '4 featured slots a month', 'Pro badge on your store', 'Custom store site (template)'], 3)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anyone can read plans" ON public.subscription_plans;
CREATE POLICY "anyone can read plans" ON public.subscription_plans
    FOR SELECT TO anon, authenticated USING (TRUE);

DROP POLICY IF EXISTS "admins manage plans" ON public.subscription_plans;
CREATE POLICY "admins manage plans" ON public.subscription_plans
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ---------- 2. payee + settings (admin editable) ----------
INSERT INTO public.platform_settings (key, value)
VALUES ('payee_name', ''), ('payee_number', ''), ('payee_method', 'MTN MoMo'), ('semester_months', '4')
ON CONFLICT (key) DO NOTHING;

-- ---------- 3. who has which plan ----------
CREATE TABLE IF NOT EXISTS public.account_subscriptions (
    user_id    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    plan_id    TEXT NOT NULL REFERENCES public.subscription_plans(id),
    period_end TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.account_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "read own subscription" ON public.account_subscriptions;
CREATE POLICY "read own subscription" ON public.account_subscriptions
    FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin());
-- no insert/update policies: only the approval function changes this table

-- Public badge info only (no phone numbers, no references)
CREATE OR REPLACE VIEW public.account_plan_badges AS
SELECT s.user_id, s.plan_id, p.pro_badge AS is_pro
FROM public.account_subscriptions s
JOIN public.subscription_plans p ON p.id = s.plan_id
WHERE s.period_end > NOW() AND p.is_active;

GRANT SELECT ON public.account_plan_badges TO anon, authenticated;

-- ---------- 4. payment requests ----------
CREATE TABLE IF NOT EXISTS public.payment_requests (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    plan_id         TEXT NOT NULL REFERENCES public.subscription_plans(id),
    period          TEXT NOT NULL CHECK (period IN ('month', 'semester')),
    amount          INTEGER NOT NULL CHECK (amount > 0),
    payee_name      TEXT NOT NULL,
    payee_number    TEXT NOT NULL,
    payee_method    TEXT NOT NULL DEFAULT '',
    payer_phone     TEXT NOT NULL,
    transaction_ref TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
    admin_note      TEXT NOT NULL DEFAULT '',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at     TIMESTAMPTZ,
    reviewed_by     UUID
);

-- one transaction ID can only be used once (ignores rejected/cancelled ones)
CREATE UNIQUE INDEX IF NOT EXISTS payment_requests_unique_ref
    ON public.payment_requests (UPPER(transaction_ref))
    WHERE status NOT IN ('rejected', 'cancelled');

CREATE INDEX IF NOT EXISTS payment_requests_status_idx ON public.payment_requests (status, created_at);

ALTER TABLE public.payment_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "read own payments" ON public.payment_requests;
CREATE POLICY "read own payments" ON public.payment_requests
    FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin());
-- writes only through the functions below

-- ---------- 5. helper functions ----------
CREATE OR REPLACE FUNCTION public.current_plan_id(p_uid UUID)
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT COALESCE(
        (SELECT s.plan_id
           FROM public.account_subscriptions s
           JOIN public.subscription_plans p ON p.id = s.plan_id
          WHERE s.user_id = p_uid AND s.period_end > NOW() AND p.is_active),
        'free');
$$;

CREATE OR REPLACE FUNCTION public.plan_limit(p_uid UUID, p_kind TEXT)
RETURNS INTEGER
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT CASE p_kind
             WHEN 'products' THEN p.products_limit
             WHEN 'services' THEN p.services_limit
             WHEN 'events'   THEN p.events_limit
           END
    FROM public.subscription_plans p
    WHERE p.id = public.current_plan_id(p_uid);
$$;

REVOKE ALL ON FUNCTION public.current_plan_id(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.plan_limit(UUID, TEXT) FROM PUBLIC;

-- ---------- 6. limits now respect the plan (same triggers, same messages) ----------
CREATE OR REPLACE FUNCTION public.enforce_product_limit()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_owner UUID;
    v_limit INTEGER;
    v_count INTEGER;
BEGIN
    IF auth.uid() IS NULL OR public.is_admin() THEN
        RETURN NEW;
    END IF;

    SELECT owner_id INTO v_owner FROM public.vendors WHERE id = NEW.vendor_id;

    SELECT COALESCE(NULLIF(btrim(value), '')::INTEGER, 4) INTO v_limit
    FROM public.platform_settings WHERE key = 'max_products_per_vendor';
    v_limit := COALESCE(public.plan_limit(v_owner, 'products'), COALESCE(v_limit, 4));

    IF v_limit <= 0 THEN
        RETURN NEW;
    END IF;

    SELECT COUNT(*) INTO v_count FROM public.products WHERE vendor_id = NEW.vendor_id;

    IF v_count >= v_limit THEN
        RAISE EXCEPTION 'You can list up to % products on your plan. Remove one to add another, or upgrade your plan.', v_limit
            USING ERRCODE = 'P0001';
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_service_limit()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_owner UUID;
    v_limit INTEGER;
    v_count INTEGER;
BEGIN
    IF auth.uid() IS NULL OR public.is_admin() THEN
        RETURN NEW;
    END IF;

    SELECT owner_id INTO v_owner FROM public.service_providers WHERE id = NEW.provider_id;

    SELECT COALESCE(NULLIF(btrim(value), '')::INTEGER, 5) INTO v_limit
    FROM public.platform_settings WHERE key = 'max_services_per_provider';
    v_limit := COALESCE(public.plan_limit(v_owner, 'services'), COALESCE(v_limit, 5));

    IF v_limit <= 0 THEN
        RETURN NEW;
    END IF;

    SELECT COUNT(*) INTO v_count FROM public.services WHERE provider_id = NEW.provider_id;

    IF v_count >= v_limit THEN
        RAISE EXCEPTION 'You can offer up to % services on your plan. Remove one to add another, or upgrade your plan.', v_limit
            USING ERRCODE = 'P0001';
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_event_limit()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_limit INTEGER;
    v_count INTEGER;
BEGIN
    IF auth.uid() IS NULL OR public.is_admin() OR NEW.created_by IS NULL THEN
        RETURN NEW;
    END IF;

    SELECT COALESCE(NULLIF(btrim(value), '')::INTEGER, 1) INTO v_limit
    FROM public.platform_settings WHERE key = 'max_events_per_account';
    v_limit := COALESCE(public.plan_limit(NEW.created_by, 'events'), COALESCE(v_limit, 1));

    IF v_limit <= 0 THEN
        RETURN NEW;
    END IF;

    SELECT COUNT(*) INTO v_count
    FROM public.events
    WHERE created_by = NEW.created_by
      AND COALESCE(end_time, start_time + INTERVAL '24 hours') >= NOW();

    IF v_count >= v_limit THEN
        RAISE EXCEPTION 'You can have % upcoming event(s) on your plan. Delete one or wait for it to end, or upgrade your plan.', v_limit
            USING ERRCODE = 'P0001';
    END IF;

    RETURN NEW;
END;
$$;

-- ---------- 7. customer submits a payment (price is read on the server, never from the browser) ----------
CREATE OR REPLACE FUNCTION public.submit_payment_request(
    p_plan   TEXT,
    p_period TEXT,
    p_phone  TEXT,
    p_ref    TEXT
)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    uid       UUID := auth.uid();
    v_plan    public.subscription_plans%ROWTYPE;
    v_amount  INTEGER;
    v_name    TEXT;
    v_number  TEXT;
    v_method  TEXT;
    v_pending INTEGER;
    v_ref     TEXT := UPPER(btrim(COALESCE(p_ref, '')));
    v_phone   TEXT := regexp_replace(COALESCE(p_phone, ''), '[\s-]', '', 'g');
    v_id      UUID;
BEGIN
    IF uid IS NULL THEN
        RAISE EXCEPTION 'Please sign in first.' USING ERRCODE = 'P0001';
    END IF;

    IF p_period NOT IN ('month', 'semester') THEN
        RAISE EXCEPTION 'Choose monthly or per semester.' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_plan FROM public.subscription_plans WHERE id = p_plan AND is_active;
    IF NOT FOUND OR v_plan.monthly_price = 0 THEN
        RAISE EXCEPTION 'Choose a paid plan.' USING ERRCODE = 'P0001';
    END IF;

    v_amount := CASE WHEN p_period = 'semester' THEN v_plan.semester_price ELSE v_plan.monthly_price END;
    IF v_amount <= 0 THEN
        RAISE EXCEPTION 'This price is not set yet. Please try again later.' USING ERRCODE = 'P0001';
    END IF;

    IF v_ref !~ '^[A-Z0-9]{6,30}$' THEN
        RAISE EXCEPTION 'Enter the transaction ID from your payment message (6 to 30 letters or numbers).' USING ERRCODE = 'P0001';
    END IF;

    IF v_phone !~ '^\+?[0-9]{9,15}$' THEN
        RAISE EXCEPTION 'Enter the phone number you paid from.' USING ERRCODE = 'P0001';
    END IF;

    SELECT value INTO v_name   FROM public.platform_settings WHERE key = 'payee_name';
    SELECT value INTO v_number FROM public.platform_settings WHERE key = 'payee_number';
    SELECT value INTO v_method FROM public.platform_settings WHERE key = 'payee_method';
    IF COALESCE(btrim(v_name), '') = '' OR COALESCE(btrim(v_number), '') = '' THEN
        RAISE EXCEPTION 'Payments are not set up yet. Please try again later.' USING ERRCODE = 'P0001';
    END IF;

    SELECT COUNT(*) INTO v_pending FROM public.payment_requests
    WHERE user_id = uid AND status = 'pending';
    IF v_pending >= 3 THEN
        RAISE EXCEPTION 'You already have payments waiting for approval. Please wait for them first.' USING ERRCODE = 'P0001';
    END IF;

    BEGIN
        INSERT INTO public.payment_requests
            (user_id, plan_id, period, amount, payee_name, payee_number, payee_method, payer_phone, transaction_ref)
        VALUES
            (uid, v_plan.id, p_period, v_amount, v_name, v_number, COALESCE(v_method, ''), v_phone, v_ref)
        RETURNING id INTO v_id;
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'This transaction ID has already been used. Check the number you typed.' USING ERRCODE = 'P0001';
    END;

    RETURN v_id;
END;
$$;

-- ---------- 8. customer cancels a payment they have not sent yet ----------
CREATE OR REPLACE FUNCTION public.cancel_payment_request(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    UPDATE public.payment_requests
    SET status = 'cancelled', reviewed_at = NOW(), reviewed_by = auth.uid()
    WHERE id = p_id AND user_id = auth.uid() AND status = 'pending';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'This payment can no longer be cancelled.' USING ERRCODE = 'P0001';
    END IF;
END;
$$;

-- ---------- 9. admin approves or rejects ----------
CREATE OR REPLACE FUNCTION public.approve_payment_request(p_id UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    r        public.payment_requests%ROWTYPE;
    v_months INTEGER;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Only admins can approve payments.' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO r FROM public.payment_requests WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment not found.' USING ERRCODE = 'P0001';
    END IF;
    IF r.status <> 'pending' THEN
        RAISE EXCEPTION 'This payment was already reviewed.' USING ERRCODE = 'P0001';
    END IF;

    SELECT COALESCE(NULLIF(btrim(value), '')::INTEGER, 4) INTO v_months
    FROM public.platform_settings WHERE key = 'semester_months';
    v_months := CASE WHEN r.period = 'semester' THEN COALESCE(v_months, 4) ELSE 1 END;

    INSERT INTO public.account_subscriptions (user_id, plan_id, period_end, updated_at)
    VALUES (r.user_id, r.plan_id, NOW() + make_interval(months => v_months), NOW())
    ON CONFLICT (user_id) DO UPDATE SET
        plan_id    = EXCLUDED.plan_id,
        period_end = (CASE WHEN public.account_subscriptions.period_end > NOW()
                           THEN public.account_subscriptions.period_end
                           ELSE NOW() END) + make_interval(months => v_months),
        updated_at = NOW();

    UPDATE public.payment_requests
    SET status = 'approved', reviewed_at = NOW(), reviewed_by = auth.uid()
    WHERE id = p_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_payment_request(p_id UUID, p_note TEXT DEFAULT '')
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Only admins can reject payments.' USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.payment_requests
    SET status = 'rejected', admin_note = COALESCE(p_note, ''), reviewed_at = NOW(), reviewed_by = auth.uid()
    WHERE id = p_id AND status = 'pending';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'This payment was already reviewed.' USING ERRCODE = 'P0001';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_payment_request(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cancel_payment_request(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.approve_payment_request(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reject_payment_request(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_payment_request(TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_payment_request(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_payment_request(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_payment_request(UUID, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';

SELECT 'Migration 026 applied: plans, payments and plan-aware limits.' AS message;
