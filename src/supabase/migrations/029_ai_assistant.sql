-- =========================================================
-- MIGRATION 029: AI assistant (usage, limits, help text)
-- Everything the assistant needs is stored here and edited from the admin
-- dashboard. The Cloudflare Worker calls ai_consume_help() with the signed-in
-- person's own login, so it needs no secret keys. Safe to run again.
-- =========================================================

-- ---------- 1. per-plan daily allowance ----------
ALTER TABLE public.subscription_plans
    ADD COLUMN IF NOT EXISTS ai_help_per_day INTEGER NOT NULL DEFAULT 5;

UPDATE public.subscription_plans SET ai_help_per_day = 5  WHERE id = 'free'  AND ai_help_per_day = 5;
UPDATE public.subscription_plans SET ai_help_per_day = 20 WHERE id = 'basic' AND ai_help_per_day = 5;
UPDATE public.subscription_plans SET ai_help_per_day = 50 WHERE id = 'pro'   AND ai_help_per_day = 5;

-- ---------- 2. admin settings ----------
INSERT INTO public.platform_settings (key, value) VALUES
    ('ai_enabled', 'true'),
    ('ai_daily_budget', '500'),
    ('ai_max_reply_tokens', '300'),
    ('ai_help_text', $help$MAK MART is the campus marketplace for Makerere University students. People buy and sell products, offer services and advertise upcoming events in one place.

BUYING
- Browse products, services and events from the Market, Services and Events pages. Use search and category filters.
- Add products to the cart and check out. Choose delivery or pickup and add an optional note for the seller. Payment is arranged with the seller (pay later).
- Message a seller in the app or contact them on WhatsApp.
- After an order or service you can leave a rating and review.

SELLING
- Anyone can sign up to become a vendor (products) or a service provider (services). The button says "Subscribe and become a vendor". After signing up and verifying your university email, you choose a plan before your dashboard opens.
- A new store or service profile is checked by an admin before it shows publicly. Paid plans go live as soon as the payment is approved.
- From the dashboard you can add products, services and events, manage orders and requests, and see insights and sales.
- You can switch between selling products and offering services without signing up again.
- Events are for advertising upcoming events only.

PLANS AND PAYING
- Plans are Free, Basic and Pro. Prices and limits are shown in the plan menu in the dashboard. Paying for a semester costs less than paying monthly.
- Payment is manual mobile money. In the payment screen you see the name and number to pay. Check that the name on your phone's confirmation matches before you send money. Then enter the phone you paid from and the transaction ID from the SMS.
- An admin checks the payment against the statement and approves it, usually within a few hours. Then the plan starts.
- MAK MART never asks for your PIN. Never share your PIN with anyone.
- Your current plan shows at the top of your dashboard. Tap it to see or change plans.

HELP
- For problems with an order, message the seller first. Use the report or complaint option for a listing or seller that breaks the rules.
- Admins approve sellers, moderate listings and handle complaints.$help$)
ON CONFLICT (key) DO NOTHING;

-- ---------- 3. usage log ----------
CREATE TABLE IF NOT EXISTS public.ai_usage (
    id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id           UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    kind              TEXT NOT NULL DEFAULT 'help',
    day               DATE NOT NULL DEFAULT ((NOW() AT TIME ZONE 'Africa/Kampala')::DATE),
    prompt_tokens     INTEGER,
    completion_tokens INTEGER,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ai_usage_user_day_idx ON public.ai_usage (user_id, day);
CREATE INDEX IF NOT EXISTS ai_usage_day_idx ON public.ai_usage (day);

ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "own ai usage" ON public.ai_usage;
CREATE POLICY "own ai usage" ON public.ai_usage
    FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "admins read ai usage" ON public.ai_usage;
CREATE POLICY "admins read ai usage" ON public.ai_usage
    FOR SELECT TO authenticated USING (public.is_admin());

REVOKE INSERT, UPDATE, DELETE ON public.ai_usage FROM anon, authenticated;

-- ---------- 4. spend one request (called by the Worker as the user) ----------
CREATE OR REPLACE FUNCTION public.ai_consume_help()
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uid     UUID := auth.uid();
    v_day     DATE := (NOW() AT TIME ZONE 'Africa/Kampala')::DATE;
    v_enabled TEXT;
    v_budget  INTEGER;
    v_limit   INTEGER;
    v_used    INTEGER;
    v_total   INTEGER;
    v_id      BIGINT;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('allowed', FALSE, 'reason', 'signin');
    END IF;

    SELECT value INTO v_enabled FROM public.platform_settings WHERE key = 'ai_enabled';
    IF COALESCE(lower(btrim(v_enabled)), 'true') <> 'true' THEN
        RETURN jsonb_build_object('allowed', FALSE, 'reason', 'off');
    END IF;

    -- one request at a time per person so the count cannot be beaten
    PERFORM pg_advisory_xact_lock(hashtext('ai_help:' || v_uid::TEXT));

    SELECT p.ai_help_per_day INTO v_limit
    FROM public.subscription_plans p
    WHERE p.id = public.current_plan_id(v_uid);
    v_limit := COALESCE(v_limit, 5);

    SELECT COUNT(*) INTO v_used FROM public.ai_usage
    WHERE user_id = v_uid AND day = v_day AND kind = 'help';

    IF v_used >= v_limit THEN
        RETURN jsonb_build_object('allowed', FALSE, 'reason', 'limit', 'used', v_used, 'limit', v_limit, 'remaining', 0);
    END IF;

    SELECT COALESCE(NULLIF(btrim(value), '')::INTEGER, 0) INTO v_budget
    FROM public.platform_settings WHERE key = 'ai_daily_budget';

    IF COALESCE(v_budget, 0) > 0 THEN
        SELECT COUNT(*) INTO v_total FROM public.ai_usage WHERE day = v_day;
        IF v_total >= v_budget THEN
            RETURN jsonb_build_object('allowed', FALSE, 'reason', 'budget');
        END IF;
    END IF;

    INSERT INTO public.ai_usage (user_id, kind, day) VALUES (v_uid, 'help', v_day) RETURNING id INTO v_id;

    RETURN jsonb_build_object('allowed', TRUE, 'id', v_id, 'used', v_used + 1, 'limit', v_limit,
                              'remaining', GREATEST(v_limit - v_used - 1, 0));
END;
$$;

-- ---------- 5. note the real size of a request (own rows only) ----------
CREATE OR REPLACE FUNCTION public.ai_record_usage(p_id BIGINT, p_prompt INTEGER, p_completion INTEGER)
RETURNS VOID
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    UPDATE public.ai_usage
       SET prompt_tokens = p_prompt, completion_tokens = p_completion
     WHERE id = p_id AND user_id = auth.uid();
$$;

-- ---------- 6. read-only numbers for the admin dashboard ----------
CREATE OR REPLACE FUNCTION public.ai_admin_summary()
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_day DATE := (NOW() AT TIME ZONE 'Africa/Kampala')::DATE;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501';
    END IF;
    RETURN jsonb_build_object(
        'today', (SELECT COUNT(*) FROM public.ai_usage WHERE day = v_day),
        'last7', (SELECT COUNT(*) FROM public.ai_usage WHERE day >= v_day - 6),
        'people_today', (SELECT COUNT(DISTINCT user_id) FROM public.ai_usage WHERE day = v_day),
        'avg_tokens', (SELECT COALESCE(ROUND(AVG(COALESCE(prompt_tokens, 0) + COALESCE(completion_tokens, 0))), 0)
                         FROM public.ai_usage WHERE day >= v_day - 6 AND prompt_tokens IS NOT NULL)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.ai_consume_help() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ai_record_usage(BIGINT, INTEGER, INTEGER) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ai_admin_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_consume_help() TO authenticated;
GRANT EXECUTE ON FUNCTION public.ai_record_usage(BIGINT, INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ai_admin_summary() TO authenticated;

SELECT 'Migration 029 applied: AI assistant tables and settings ready.' AS message;
