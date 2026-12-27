-- =========================================================
-- MIGRATION 032: plan prices in US dollars, with a live UGX quote
--
-- Run after 031. Safe to run again.
--  1. Plan prices become US dollars (cents allowed). Existing UGX prices are
--     converted ONCE, at the fallback rate below, rounded to the nearest 0.50.
--     Check them in Admin > Plans and prices afterwards.
--  2. Payment requests remember the dollar price AND the UGX amount quoted
--     to the customer at the live rate, so you can match your MoMo statement.
--     Old payments stay as UGX and are labelled that way.
--  3. Admin-editable exchange-rate settings (fallback rate and safe range).
-- =========================================================

-- ---------- 1. settings (admin editable, nothing hard-coded) ----------
INSERT INTO public.platform_settings (key, value) VALUES
    ('fx_fallback_ugx_per_usd', '4300'),   -- used when the live rate can't be fetched
    ('fx_min_ugx_per_usd',      '3000'),   -- live rates outside this range are ignored
    ('fx_max_ugx_per_usd',      '6500')
ON CONFLICT (key) DO NOTHING;

-- ---------- 2. prices become dollars ----------
ALTER TABLE public.subscription_plans
    ALTER COLUMN monthly_price  TYPE NUMERIC(10,2),
    ALTER COLUMN semester_price TYPE NUMERIC(10,2);

ALTER TABLE public.payment_requests
    ALTER COLUMN amount TYPE NUMERIC(10,2);

ALTER TABLE public.payment_requests
    ADD COLUMN IF NOT EXISTS currency   TEXT NOT NULL DEFAULT 'UGX',
    ADD COLUMN IF NOT EXISTS fx_rate    NUMERIC(12,4),
    ADD COLUMN IF NOT EXISTS quoted_ugx INTEGER;

-- one-time conversion of the old UGX prices (only while plan_currency is not set yet)
DO $$
DECLARE
    v_rate NUMERIC;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.platform_settings WHERE key = 'plan_currency') THEN
        SELECT COALESCE(NULLIF(btrim(value), '')::NUMERIC, 4300) INTO v_rate
        FROM public.platform_settings WHERE key = 'fx_fallback_ugx_per_usd';
        v_rate := COALESCE(v_rate, 4300);

        UPDATE public.subscription_plans
        SET monthly_price  = ROUND((monthly_price  / v_rate) * 2) / 2,
            semester_price = ROUND((semester_price / v_rate) * 2) / 2;

        INSERT INTO public.platform_settings (key, value) VALUES ('plan_currency', 'USD');
    END IF;
END $$;

-- ---------- 3. submitting a payment: dollar price is the truth, UGX is the quote ----------
DROP FUNCTION IF EXISTS public.submit_payment_request(TEXT, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.submit_payment_request(
    p_plan    TEXT,
    p_period  TEXT,
    p_phone   TEXT,
    p_ref     TEXT,
    p_fx_rate NUMERIC DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    uid       UUID := auth.uid();
    v_plan    public.subscription_plans%ROWTYPE;
    v_amount  NUMERIC(10,2);
    v_name    TEXT;
    v_number  TEXT;
    v_method  TEXT;
    v_pending INTEGER;
    v_ref     TEXT := UPPER(btrim(COALESCE(p_ref, '')));
    v_phone   TEXT := regexp_replace(COALESCE(p_phone, ''), '[\s-]', '', 'g');
    v_fallback NUMERIC;
    v_min      NUMERIC;
    v_max      NUMERIC;
    v_rate     NUMERIC;
    v_quote    INTEGER;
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

    -- exchange rate: use the live rate the browser saw only if it is inside your safe range
    SELECT COALESCE(NULLIF(btrim(value), '')::NUMERIC, 4300) INTO v_fallback FROM public.platform_settings WHERE key = 'fx_fallback_ugx_per_usd';
    SELECT COALESCE(NULLIF(btrim(value), '')::NUMERIC, 3000) INTO v_min      FROM public.platform_settings WHERE key = 'fx_min_ugx_per_usd';
    SELECT COALESCE(NULLIF(btrim(value), '')::NUMERIC, 6500) INTO v_max      FROM public.platform_settings WHERE key = 'fx_max_ugx_per_usd';
    v_fallback := COALESCE(v_fallback, 4300);
    v_min := COALESCE(v_min, 3000);
    v_max := COALESCE(v_max, 6500);

    v_rate := CASE WHEN p_fx_rate IS NOT NULL AND p_fx_rate BETWEEN v_min AND v_max THEN p_fx_rate ELSE v_fallback END;
    v_quote := (ROUND((v_amount * v_rate) / 100) * 100)::INTEGER;   -- nearest 100 shillings

    SELECT COUNT(*) INTO v_pending FROM public.payment_requests
    WHERE user_id = uid AND status = 'pending';
    IF v_pending >= 3 THEN
        RAISE EXCEPTION 'You already have payments waiting for approval. Please wait for them first.' USING ERRCODE = 'P0001';
    END IF;

    BEGIN
        INSERT INTO public.payment_requests
            (user_id, plan_id, period, amount, currency, fx_rate, quoted_ugx,
             payee_name, payee_number, payee_method, payer_phone, transaction_ref)
        VALUES
            (uid, v_plan.id, p_period, v_amount, 'USD', v_rate, v_quote,
             v_name, v_number, COALESCE(v_method, ''), v_phone, v_ref)
        RETURNING id INTO v_id;
    EXCEPTION WHEN unique_violation THEN
        RAISE EXCEPTION 'This transaction ID has already been used. Check the number you typed.' USING ERRCODE = 'P0001';
    END;

    RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_payment_request(TEXT, TEXT, TEXT, TEXT, NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_payment_request(TEXT, TEXT, TEXT, TEXT, NUMERIC) TO authenticated;

NOTIFY pgrst, 'reload schema';

SELECT 'Migration 032 applied: plan prices are in US dollars with a live UGX quote.' AS message;
