-- =========================================================
-- MIGRATION 031: smart search, help guides, AI model lists per plan
--
-- Run after 029. This file includes everything from 030, so you can skip 030.
--  1. help_articles: FAQ entries the admin writes (searched with no AI)
--  2. search_index: embeddings so searches understand meaning (pgvector)
--  3. plans: an ordered list of AI models, a general-knowledge switch,
--     and the chat assistant is only for plans that give a daily allowance
--  4. failed AI answers are refunded
-- Safe to run again.
-- =========================================================

-- ---------- 0. extension ----------
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

-- ---------- 1. help articles (FAQ) ----------
CREATE TABLE IF NOT EXISTS public.help_articles (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    question    TEXT NOT NULL,
    answer      TEXT NOT NULL,
    keywords    TEXT NOT NULL DEFAULT '',
    sort_order  INTEGER NOT NULL DEFAULT 0,
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.help_articles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anyone reads active help" ON public.help_articles;
CREATE POLICY "anyone reads active help" ON public.help_articles
    FOR SELECT TO anon, authenticated USING (is_active OR public.is_admin());

DROP POLICY IF EXISTS "admins manage help" ON public.help_articles;
CREATE POLICY "admins manage help" ON public.help_articles
    FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP TRIGGER IF EXISTS help_articles_updated_at ON public.help_articles;
CREATE TRIGGER help_articles_updated_at BEFORE UPDATE ON public.help_articles
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- Starter guides (only when the table is empty). {{plans}} is replaced with
-- the live plan names and prices, so prices are never typed here.
INSERT INTO public.help_articles (question, answer, keywords, sort_order)
SELECT * FROM (VALUES
 ('How do I become a vendor?',
  'Tap "Subscribe and become a vendor" and sign up with your Makerere webmail. Verify your email, then choose a plan (Free or a paid plan) before your dashboard opens. An admin checks new stores before they show publicly. Paid plans go live as soon as your payment is approved.',
  'sell seller vendor store shop register sign up start selling open a shop join', 10),
 ('What are the plans and prices?',
  E'Here are the current plans:\n{{plans}}\nBuying, cart, checkout, messaging and reviews are free on every plan.',
  'plan plans price prices cost subscription subscribe free basic pro monthly semester how much', 20),
 ('How do I pay for a plan?',
  'Payment is by mobile money, sent by you from your own phone. In the payment screen you see the name and number to pay. Check that the name on your phone''s confirmation screen matches before you send. Then enter the phone you paid from and the transaction ID from the SMS, and send the request. An admin checks the payment and approves it, usually within a few hours.',
  'pay payment mobile money momo airtel mtn transaction id subscribe checkout upgrade', 30),
 ('Is it safe to pay? Will you ask for my PIN?',
  'MAK MART never asks for your PIN. Never share your PIN or a verification code with anyone. Always check that the name shown on your phone matches the payee name in the payment screen before you pay.',
  'safe safety scam pin password fraud trust secure', 40),
 ('How long does plan approval take?',
  'An admin matches your transaction ID against the payment statement and approves it, usually within a few hours. Your plan and store go live as soon as it is approved. You do not need to pay again.',
  'approval approve waiting pending how long paid not active', 50),
 ('How do I see or change my plan?',
  'Your current plan shows at the top of your dashboard. Tap it to see the plans and upgrade.',
  'change upgrade downgrade plan chip current plan', 60),
 ('How do I add a product?',
  'Open your dashboard, go to Products, tap Add product, fill in the name, price, photo and stock, and save. How many products you can list depends on your plan.',
  'add list post upload product item sell new listing', 70),
 ('How do I offer a service?',
  'Open your dashboard, go to Services and add your service with a description and price. You can switch between selling products and offering services without signing up again.',
  'service services offer provider tutor repair add', 80),
 ('How do I advertise an event?',
  'Open your dashboard, go to Events and add your event with the place and time. Events are for advertising upcoming events. How many you can advertise depends on your plan.',
  'event events advertise promote party concert add', 90),
 ('How do I buy something?',
  'Browse the Market, add products to your cart and check out. Choose delivery or pickup and add a note for the seller if you want. Payment is arranged with the seller.',
  'buy order purchase cart checkout shop how to buy', 100),
 ('How do I contact a seller?',
  'Open the product or the store page and tap Message to chat in the app, or use the seller''s WhatsApp button when it is there.',
  'contact message chat whatsapp seller vendor talk', 110),
 ('How do I leave a review?',
  'After an order or a service, open it and give a star rating and a short review. Reviews help other students trust good sellers.',
  'review rate rating stars feedback', 120),
 ('A seller or listing breaks the rules. What do I do?',
  'Use the report or complaint option on the listing or the store page. Admins review reports and remove listings or sellers that break the rules.',
  'report complaint scam fake abuse problem seller bad', 130)
) AS seed(question, answer, keywords, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.help_articles);

-- ---------- 2. admin settings ----------
INSERT INTO public.platform_settings (key, value) VALUES
    ('ai_search_enabled', 'true'),
    ('ai_search_min_score', '0.5')
ON CONFLICT (key) DO NOTHING;

-- ---------- 3. search index ----------
CREATE TABLE IF NOT EXISTS public.search_index (
    kind         TEXT NOT NULL,
    ref_id       UUID NOT NULL,
    content_hash TEXT NOT NULL,
    embedding    extensions.vector(768) NOT NULL,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (kind, ref_id)
);

-- Only the functions below can touch it (no direct access, no policies)
ALTER TABLE public.search_index ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.search_index FROM anon, authenticated;

-- text that describes a product, used to build its embedding
CREATE OR REPLACE FUNCTION public.search_text_product(p_id UUID)
RETURNS TEXT
LANGUAGE sql STABLE SET search_path = public AS $$
    SELECT LEFT(concat_ws('. ',
        p.name,
        NULLIF(btrim(p.description), ''),
        'Category: ' || c.name,
        'Sold by ' || v.business_name,
        'Condition: ' || p.condition,
        'Location: ' || NULLIF(btrim(p.location), '')
    ), 1500)
    FROM public.products p
    LEFT JOIN public.categories c ON c.id = p.category_id
    LEFT JOIN public.vendors v ON v.id = p.vendor_id
    WHERE p.id = p_id;
$$;

-- may this person (re)index this item? its owner, or an admin
CREATE OR REPLACE FUNCTION public.search_can_index(p_kind TEXT, p_ref UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF auth.uid() IS NULL THEN RETURN FALSE; END IF;
    IF public.is_admin() THEN RETURN TRUE; END IF;
    IF p_kind = 'product' THEN
        RETURN EXISTS (
            SELECT 1 FROM public.products p JOIN public.vendors v ON v.id = p.vendor_id
            WHERE p.id = p_ref AND v.owner_id = auth.uid()
        );
    END IF;
    RETURN FALSE;
END;
$$;

CREATE OR REPLACE FUNCTION public.search_index_text(p_kind TEXT, p_ref UUID)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_text TEXT;
BEGIN
    IF p_kind <> 'product' OR NOT public.search_can_index(p_kind, p_ref) THEN RETURN NULL; END IF;
    v_text := public.search_text_product(p_ref);
    IF v_text IS NULL THEN RETURN NULL; END IF;
    RETURN jsonb_build_object('text', v_text, 'hash', md5(v_text));
END;
$$;

CREATE OR REPLACE FUNCTION public.search_index_upsert(p_kind TEXT, p_ref UUID, p_hash TEXT, p_embedding FLOAT8[])
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
BEGIN
    IF NOT public.search_can_index(p_kind, p_ref) THEN
        RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
    END IF;
    IF array_length(p_embedding, 1) IS DISTINCT FROM 768 THEN
        RAISE EXCEPTION 'Embedding must have 768 numbers';
    END IF;
    INSERT INTO public.search_index (kind, ref_id, content_hash, embedding, updated_at)
    VALUES (p_kind, p_ref, p_hash, p_embedding::extensions.vector(768), NOW())
    ON CONFLICT (kind, ref_id) DO UPDATE
       SET content_hash = EXCLUDED.content_hash, embedding = EXCLUDED.embedding, updated_at = NOW();
END;
$$;

-- admin: items that still need an embedding (new or changed)
CREATE OR REPLACE FUNCTION public.search_index_pending(p_limit INTEGER DEFAULT 25)
RETURNS TABLE (kind TEXT, ref_id UUID, text TEXT, hash TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501';
    END IF;
    RETURN QUERY
    SELECT 'product'::TEXT, t.id, t.txt, md5(t.txt)
    FROM (
        SELECT p.id, public.search_text_product(p.id) AS txt
        FROM public.products p
        WHERE p.is_available
    ) t
    LEFT JOIN public.search_index si ON si.kind = 'product' AND si.ref_id = t.id
    WHERE t.txt IS NOT NULL AND si.content_hash IS DISTINCT FROM md5(t.txt)
    LIMIT GREATEST(LEAST(p_limit, 100), 1);
END;
$$;

CREATE OR REPLACE FUNCTION public.search_index_upsert_many(p_items JSONB)
RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
    e JSONB;
    v_vec FLOAT8[];
    n INTEGER := 0;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501';
    END IF;
    FOR e IN SELECT * FROM jsonb_array_elements(p_items) LOOP
        SELECT array_agg(x::FLOAT8) INTO v_vec FROM jsonb_array_elements_text(e->'embedding') x;
        IF array_length(v_vec, 1) = 768 THEN
            INSERT INTO public.search_index (kind, ref_id, content_hash, embedding, updated_at)
            VALUES (e->>'kind', (e->>'ref_id')::UUID, e->>'hash', v_vec::extensions.vector(768), NOW())
            ON CONFLICT (kind, ref_id) DO UPDATE
               SET content_hash = EXCLUDED.content_hash, embedding = EXCLUDED.embedding, updated_at = NOW();
            n := n + 1;
        END IF;
    END LOOP;
    RETURN n;
END;
$$;

CREATE OR REPLACE FUNCTION public.search_index_stats()
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_total INTEGER; v_done INTEGER;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501';
    END IF;
    SELECT COUNT(*) INTO v_total FROM public.products WHERE is_available;
    SELECT COUNT(*) INTO v_done
      FROM public.products p JOIN public.search_index si ON si.kind = 'product' AND si.ref_id = p.id
     WHERE p.is_available AND si.content_hash = md5(public.search_text_product(p.id));
    RETURN jsonb_build_object('total', v_total, 'indexed', v_done, 'pending', GREATEST(v_total - v_done, 0));
END;
$$;

-- the search itself: closest products to the question's embedding
CREATE OR REPLACE FUNCTION public.smart_search(
    p_embedding FLOAT8[], p_kind TEXT DEFAULT 'product', p_limit INTEGER DEFAULT 12, p_min FLOAT8 DEFAULT NULL
)
RETURNS TABLE (ref_id UUID, score FLOAT8)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
    v_min FLOAT8;
    v_on  TEXT;
    v_q   extensions.vector(768);
BEGIN
    SELECT value INTO v_on FROM public.platform_settings WHERE key = 'ai_search_enabled';
    IF COALESCE(lower(btrim(v_on)), 'true') <> 'true' OR p_kind <> 'product' THEN RETURN; END IF;
    IF array_length(p_embedding, 1) IS DISTINCT FROM 768 THEN RETURN; END IF;

    v_min := COALESCE(p_min, NULLIF(btrim((SELECT value FROM public.platform_settings WHERE key = 'ai_search_min_score')), '')::FLOAT8, 0.5);
    v_q := p_embedding::extensions.vector(768);

    RETURN QUERY
    SELECT si.ref_id, (1 - (si.embedding <=> v_q))::FLOAT8 AS score
    FROM public.search_index si
    JOIN public.products p ON p.id = si.ref_id AND p.is_available
    JOIN public.vendors v ON v.id = p.vendor_id AND v.is_active
    WHERE si.kind = 'product' AND (1 - (si.embedding <=> v_q)) >= v_min
    ORDER BY si.embedding <=> v_q
    LIMIT GREATEST(LEAST(p_limit, 30), 1);
END;
$$;

-- a deleted product leaves nothing behind in the index
CREATE OR REPLACE FUNCTION public.search_index_cleanup()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    DELETE FROM public.search_index WHERE kind = 'product' AND ref_id = OLD.id;
    RETURN OLD;
END;
$$;
DROP TRIGGER IF EXISTS products_search_cleanup ON public.products;
CREATE TRIGGER products_search_cleanup AFTER DELETE ON public.products
    FOR EACH ROW EXECUTE FUNCTION public.search_index_cleanup();

REVOKE ALL ON FUNCTION public.search_can_index(TEXT, UUID), public.search_index_text(TEXT, UUID),
    public.search_index_upsert(TEXT, UUID, TEXT, FLOAT8[]), public.search_index_pending(INTEGER),
    public.search_index_upsert_many(JSONB), public.search_index_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_can_index(TEXT, UUID), public.search_index_text(TEXT, UUID),
    public.search_index_upsert(TEXT, UUID, TEXT, FLOAT8[]), public.search_index_pending(INTEGER),
    public.search_index_upsert_many(JSONB), public.search_index_stats() TO authenticated;
GRANT EXECUTE ON FUNCTION public.smart_search(FLOAT8[], TEXT, INTEGER, FLOAT8) TO anon, authenticated;

-- ---------- 4. AI assistant: models per plan, refunds, chat only for plans that include it ----------
ALTER TABLE public.subscription_plans ADD COLUMN IF NOT EXISTS ai_model TEXT;
ALTER TABLE public.subscription_plans ADD COLUMN IF NOT EXISTS ai_models TEXT[];
ALTER TABLE public.subscription_plans ADD COLUMN IF NOT EXISTS ai_general_knowledge BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.ai_usage ADD COLUMN IF NOT EXISTS done BOOLEAN NOT NULL DEFAULT FALSE;

-- carry over a single model chosen earlier
UPDATE public.subscription_plans SET ai_models = ARRAY[ai_model]
 WHERE ai_models IS NULL AND ai_model IS NOT NULL AND btrim(ai_model) <> '';

-- Starting setup (only where the admin has not set anything): the chat assistant is part of paid plans
UPDATE public.subscription_plans SET ai_help_per_day = 0 WHERE id = 'free' AND ai_help_per_day = 5;
UPDATE public.subscription_plans SET ai_help_per_day = 20 WHERE id = 'basic' AND ai_help_per_day = 5;
UPDATE public.subscription_plans SET ai_help_per_day = 50 WHERE id = 'pro' AND ai_help_per_day = 5;
UPDATE public.subscription_plans SET ai_models = ARRAY['@cf/mistralai/mistral-small-3.1-24b-instruct', '@cf/meta/llama-4-scout-17b-16e-instruct']
 WHERE id = 'basic' AND ai_models IS NULL;
UPDATE public.subscription_plans SET ai_models = ARRAY['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/mistralai/mistral-small-3.1-24b-instruct', '@cf/meta/llama-4-scout-17b-16e-instruct'],
       ai_general_knowledge = TRUE
 WHERE id = 'pro' AND ai_models IS NULL;

CREATE OR REPLACE FUNCTION public.ai_consume_help()
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uid     UUID := auth.uid();
    v_day     DATE := (NOW() AT TIME ZONE 'Africa/Kampala')::DATE;
    v_enabled TEXT;
    v_budget  INTEGER;
    v_limit   INTEGER;
    v_models  TEXT[];
    v_general BOOLEAN;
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

    SELECT p.ai_help_per_day,
           COALESCE(p.ai_models, CASE WHEN NULLIF(btrim(p.ai_model), '') IS NOT NULL THEN ARRAY[p.ai_model] END),
           p.ai_general_knowledge
      INTO v_limit, v_models, v_general
    FROM public.subscription_plans p
    WHERE p.id = public.current_plan_id(v_uid);
    v_limit := COALESCE(v_limit, 0);

    -- plans with no allowance do not include the chat assistant
    IF v_limit <= 0 THEN
        RETURN jsonb_build_object('allowed', FALSE, 'reason', 'plan');
    END IF;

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
                              'remaining', GREATEST(v_limit - v_used - 1, 0),
                              'models', to_jsonb(COALESCE(v_models, ARRAY[]::TEXT[])),
                              'general', COALESCE(v_general, FALSE));
END;
$$;

CREATE OR REPLACE FUNCTION public.ai_record_usage(p_id BIGINT, p_prompt INTEGER, p_completion INTEGER)
RETURNS VOID
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    UPDATE public.ai_usage
       SET prompt_tokens = p_prompt, completion_tokens = p_completion, done = TRUE
     WHERE id = p_id AND user_id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.ai_refund_help(p_id BIGINT)
RETURNS VOID
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    DELETE FROM public.ai_usage
     WHERE id = p_id AND user_id = auth.uid() AND done = FALSE
       AND created_at > NOW() - INTERVAL '10 minutes';
$$;

REVOKE ALL ON FUNCTION public.ai_refund_help(BIGINT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_refund_help(BIGINT) TO authenticated;

SELECT 'Migration 031 applied: smart search, help guides and AI model lists are ready.' AS message;
