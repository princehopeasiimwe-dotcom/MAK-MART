import { supabase } from "../lib/supabase";

// Everything money-related lives in the database. The browser only reads
// prices and sends a request; the server works out the amount itself.
const SubscriptionService = {
  async listPlans() {
    const { data, error } = await supabase
      .from("subscription_plans")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });
    if (error) throw error;
    return data || [];
  },

  // Admin view: includes inactive plans too
  async listAllPlans() {
    const { data, error } = await supabase
      .from("subscription_plans")
      .select("*")
      .order("sort_order", { ascending: true });
    if (error) throw error;
    return data || [];
  },

  async savePlan(id, updates) {
    const { error } = await supabase
      .from("subscription_plans")
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) throw error;
  },

  async getMySubscription(userId) {
    const { data, error } = await supabase
      .from("account_subscriptions")
      .select("plan_id, period_end")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    if (!data || new Date(data.period_end) <= new Date()) return null;
    return data;
  },

  // What this account may list right now: {plan_id, plan_name, products, services, events}.
  // 0 means no limit. Same numbers the database enforces.
  async getMyLimits() {
    const { data, error } = await supabase.rpc("my_plan_limits");
    if (error) throw error;
    return data;
  },

  async getPayee() {
    const keys = ["payee_name", "payee_number", "payee_method", "semester_months"];
    const { data, error } = await supabase
      .from("platform_settings")
      .select("key, value")
      .in("key", keys);
    if (error) throw error;
    const map = Object.fromEntries((data || []).map((row) => [row.key, row.value || ""]));
    return {
      name: map.payee_name || "",
      number: map.payee_number || "",
      method: map.payee_method || "Mobile money",
      semesterMonths: Number(map.semester_months) || 4,
    };
  },

  // Exchange-rate numbers the admin controls (used when the live rate can't be fetched)
  async getFxSettings() {
    const keys = ["fx_fallback_ugx_per_usd", "fx_min_ugx_per_usd", "fx_max_ugx_per_usd"];
    const { data, error } = await supabase.from("platform_settings").select("key, value").in("key", keys);
    if (error) throw error;
    const map = Object.fromEntries((data || []).map((row) => [row.key, row.value || ""]));
    return {
      fallback: map.fx_fallback_ugx_per_usd || "4300",
      min: map.fx_min_ugx_per_usd || "3000",
      max: map.fx_max_ugx_per_usd || "6500",
    };
  },

  async saveFxSettings({ fallback, min, max }) {
    const rows = [
      { key: "fx_fallback_ugx_per_usd", value: String(fallback).trim() },
      { key: "fx_min_ugx_per_usd", value: String(min).trim() },
      { key: "fx_max_ugx_per_usd", value: String(max).trim() },
    ];
    const { error } = await supabase
      .from("platform_settings")
      .upsert(rows.map((row) => ({ ...row, updated_at: new Date().toISOString() })));
    if (error) throw error;
  },

  async savePayee({ name, number, method, semesterMonths }) {
    const rows = [
      { key: "payee_name", value: name.trim() },
      { key: "payee_number", value: number.trim() },
      { key: "payee_method", value: method.trim() },
      { key: "semester_months", value: String(semesterMonths) },
    ];
    const { error } = await supabase
      .from("platform_settings")
      .upsert(rows.map((row) => ({ ...row, updated_at: new Date().toISOString() })));
    if (error) throw error;
  },

  async submitPayment({ planId, period, phone, transactionRef, fxRate }) {
    const { data, error } = await supabase.rpc("submit_payment_request", {
      p_plan: planId,
      p_period: period,
      p_phone: phone,
      p_ref: transactionRef,
      p_fx_rate: Number.isFinite(Number(fxRate)) ? Number(fxRate) : null,
    });
    if (error) throw error;
    return data;
  },

  async listMyPayments() {
    const { data, error } = await supabase
      .from("payment_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(20);
    if (error) throw error;
    return data || [];
  },

  async cancelPayment(id) {
    const { error } = await supabase.rpc("cancel_payment_request", { p_id: id });
    if (error) throw error;
  },

  async listPayments(status) {
    let query = supabase
      .from("payment_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);
    if (status) query = query.eq("status", status);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  },

  async approvePayment(id) {
    const { error } = await supabase.rpc("approve_payment_request", { p_id: id });
    if (error) throw error;
  },

  async rejectPayment(id, note) {
    const { error } = await supabase.rpc("reject_payment_request", { p_id: id, p_note: note || "" });
    if (error) throw error;
  },

  // Everything the dashboard needs to show the plan and decide whether to ask for a choice
  async getMyPlanStatus(userId) {
    const [onboarding, subscription, latest] = await Promise.all([
      supabase.from("account_onboarding").select("choice").eq("user_id", userId).maybeSingle(),
      this.getMySubscription(userId),
      supabase
        .from("payment_requests")
        .select("id, plan_id, period, status, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (onboarding.error) throw onboarding.error;
    if (latest.error) throw latest.error;
    const latestPayment = latest.data || null;
    return {
      choice: onboarding.data?.choice ?? null,
      subscription,
      latestPayment,
      pending: latestPayment?.status === "pending",
    };
  },

  async chooseFreePlan() {
    const { error } = await supabase.rpc("choose_free_plan");
    if (error) throw error;
  },

  // Public badges: { [userId]: true } for accounts with an active Pro plan
  async getProBadges(userIds) {
    if (!userIds?.length) return {};
    const { data, error } = await supabase
      .from("account_plan_badges")
      .select("user_id, is_pro")
      .in("user_id", userIds);
    if (error) return {};
    return Object.fromEntries((data || []).filter((row) => row.is_pro).map((row) => [row.user_id, true]));
  },
};

export default SubscriptionService;