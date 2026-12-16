-- =========================================================
-- MIGRATION 028: events are for advertising only
-- There is no guest list, so the guest export feature is removed from the
-- plans and the event slot is described as advertising. Safe to run again.
-- =========================================================

UPDATE public.subscription_plans
SET guest_export = FALSE,
    highlights = array_remove(highlights, 'Guest list export'),
    updated_at = NOW()
WHERE id IN ('basic', 'pro');

UPDATE public.subscription_plans
SET highlights = highlights || ARRAY['Advertise one event a month in the featured slot']
WHERE id = 'basic' AND NOT ('Advertise one event a month in the featured slot' = ANY (highlights));

UPDATE public.subscription_plans
SET highlights = highlights || ARRAY['Advertise up to three events a month in the featured slot']
WHERE id = 'pro' AND NOT ('Advertise up to three events a month in the featured slot' = ANY (highlights));

SELECT 'Migration 028 applied: guest export removed, events are advertising only.' AS message;
