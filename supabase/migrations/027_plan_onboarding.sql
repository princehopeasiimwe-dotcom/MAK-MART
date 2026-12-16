-- =========================================================
-- MIGRATION 027: plan choice when someone becomes a vendor / provider
--
-- 1. Records whether a new seller has chosen Free or a paid plan.
--    Until they choose, the dashboard shows the plan menu first.
-- 2. Approving a payment also activates that account's store and
--    service profile, so the admin only approves once.
-- Safe to run more than once.
-- =========================================================

-- ---------- 1. choice record ----------
CREATE TABLE IF NOT EXISTS public.account_onboarding (
    user_id    UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    choice     TEXT NOT NULL CHECK (choice IN ('free', 'paid', 'legacy')),
    chosen_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.account_onboarding ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "read own onboarding" ON public.account_onboarding;
CREATE POLICY "read own onboarding" ON public.account_onboarding
    FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin());

-- Existing sellers were already set up before plans existed: never block them.
INSERT INTO public.account_onboarding (user_id, choice)
SELECT owner_id, 'legacy' FROM public.vendors WHERE owner_id IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.account_onboarding (user_id, choice)
SELECT owner_id, 'legacy' FROM public.service_providers WHERE owner_id IS NOT NULL
ON CONFLICT (user_id) DO NOTHING;

-- Any payment request means the person chose a paid plan
CREATE OR REPLACE FUNCTION public.mark_paid_choice()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    INSERT INTO public.account_onboarding (user_id, choice, chosen_at)
    VALUES (NEW.user_id, 'paid', NOW())
    ON CONFLICT (user_id) DO UPDATE SET choice = 'paid', chosen_at = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS payment_requests_mark_paid ON public.payment_requests;
CREATE TRIGGER payment_requests_mark_paid
AFTER INSERT ON public.payment_requests
FOR EACH ROW EXECUTE FUNCTION public.mark_paid_choice();

-- Free plan: only when no paid plan is active
CREATE OR REPLACE FUNCTION public.choose_free_plan()
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    uid UUID := auth.uid();
BEGIN
    IF uid IS NULL THEN
        RAISE EXCEPTION 'Please sign in first.' USING ERRCODE = 'P0001';
    END IF;

    IF public.current_plan_id(uid) <> 'free' THEN
        RAISE EXCEPTION 'You already have a paid plan running.' USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.account_onboarding (user_id, choice, chosen_at)
    VALUES (uid, 'free', NOW())
    ON CONFLICT (user_id) DO UPDATE SET choice = 'free', chosen_at = NOW();
END;
$$;

REVOKE ALL ON FUNCTION public.choose_free_plan() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.choose_free_plan() TO authenticated;

-- ---------- 2. approving a payment activates the account's store / services ----------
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

    -- the plan is approved, so the store / service profile goes live with it
    UPDATE public.vendors SET is_active = TRUE WHERE owner_id = r.user_id;
    UPDATE public.service_providers SET is_active = TRUE WHERE owner_id = r.user_id;

    UPDATE public.payment_requests
    SET status = 'approved', reviewed_at = NOW(), reviewed_by = auth.uid()
    WHERE id = p_id;
END;
$$;

NOTIFY pgrst, 'reload schema';

SELECT 'Migration 027 applied: plan choice on signup and approval activates the store.' AS message;
