-- =========================================================
-- MIGRATION 030: AI model per plan, and refunds for failed answers
-- Each plan can use its own Workers AI model (set in the admin dashboard).
-- A failed answer no longer uses up the person's daily allowance.
-- Safe to run again.
-- =========================================================

ALTER TABLE public.subscription_plans ADD COLUMN IF NOT EXISTS ai_model TEXT;
ALTER TABLE public.ai_usage ADD COLUMN IF NOT EXISTS done BOOLEAN NOT NULL DEFAULT FALSE;

-- Starting suggestions (only where the admin has not chosen one). Change them any time in the admin dashboard.
UPDATE public.subscription_plans SET ai_model = '@cf/meta/llama-3.2-3b-instruct'          WHERE id = 'free'  AND ai_model IS NULL;
UPDATE public.subscription_plans SET ai_model = '@cf/meta/llama-3.1-8b-instruct-fp8'      WHERE id = 'basic' AND ai_model IS NULL;
UPDATE public.subscription_plans SET ai_model = '@cf/meta/llama-3.3-70b-instruct-fp8-fast' WHERE id = 'pro'   AND ai_model IS NULL;

-- spend one request and say which model to use
CREATE OR REPLACE FUNCTION public.ai_consume_help()
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uid     UUID := auth.uid();
    v_day     DATE := (NOW() AT TIME ZONE 'Africa/Kampala')::DATE;
    v_enabled TEXT;
    v_budget  INTEGER;
    v_limit   INTEGER;
    v_model   TEXT;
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

    PERFORM pg_advisory_xact_lock(hashtext('ai_help:' || v_uid::TEXT));

    SELECT p.ai_help_per_day, NULLIF(btrim(p.ai_model), '') INTO v_limit, v_model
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
                              'remaining', GREATEST(v_limit - v_used - 1, 0), 'model', v_model);
END;
$$;

-- an answer was delivered: mark the request as done (it can no longer be refunded)
CREATE OR REPLACE FUNCTION public.ai_record_usage(p_id BIGINT, p_prompt INTEGER, p_completion INTEGER)
RETURNS VOID
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    UPDATE public.ai_usage
       SET prompt_tokens = p_prompt, completion_tokens = p_completion, done = TRUE
     WHERE id = p_id AND user_id = auth.uid();
$$;

-- the answer failed: give the request back. Only unfinished requests of your own can be refunded.
CREATE OR REPLACE FUNCTION public.ai_refund_help(p_id BIGINT)
RETURNS VOID
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    DELETE FROM public.ai_usage
     WHERE id = p_id AND user_id = auth.uid() AND done = FALSE
       AND created_at > NOW() - INTERVAL '10 minutes';
$$;

REVOKE ALL ON FUNCTION public.ai_refund_help(BIGINT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_refund_help(BIGINT) TO authenticated;

SELECT 'Migration 030 applied: AI model per plan and refunds for failed answers.' AS message;
