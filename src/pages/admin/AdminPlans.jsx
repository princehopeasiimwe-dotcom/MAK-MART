import { useCallback, useEffect, useRef, useState } from "react";
import SettingsService from "../../services/settingsService";
import AiService from "../../services/aiService";
import SubscriptionService from "../../services/subscriptionService";
import { formatUgxCode, formatUSD, usdToUgx } from "../../utils/currency";
import useExchangeRate from "../../services/fxService";
import { formatDateTime } from "../../utils/formatters";
import { PAYMENT_STATUS_LABEL } from "../../utils/payments";
import "../../styles/plans.css";

const TABS = [
  { key: "pending", label: "Waiting for approval" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Not approved" },
  { key: "plans", label: "Plans and prices" },
  { key: "payee", label: "Payee details" },
  { key: "ai", label: "AI assistant" },
];

// Old payments were in shillings; new ones are in dollars with the shilling amount quoted at the time.
function amountText(payment) {
  if (payment.currency === "USD") return formatUSD(payment.amount);
  return formatUgxCode(payment.amount);
}

function QuoteLine({ payment }) {
  if (payment.currency !== "USD" || payment.quoted_ugx == null) return null;
  return (
    <span className="mm-price__ugx" style={{ display: "block", marginTop: 2 }}>
      Customer was asked to send {formatUgxCode(payment.quoted_ugx)} (rate {Math.round(Number(payment.fx_rate)).toLocaleString("en-UG")})
    </span>
  );
}

function Notice({ tone = "ok", children }) {
  if (!children) return null;
  return <div className={`mm-pl-notice${tone === "error" ? " is-error" : ""}`} role="status">{children}</div>;
}

function AdminPlans() {
  const [tab, setTab] = useState("pending");
  const [payments, setPayments] = useState([]);
  const [plans, setPlans] = useState([]);
  const [payee, setPayee] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState(null);

  const flash = (text, tone = "ok") => {
    setNotice({ text, tone });
    setTimeout(() => setNotice(null), 4000);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === "plans") setPlans(await SubscriptionService.listAllPlans());
      else if (tab === "payee") setPayee(await SubscriptionService.getPayee());
      else if (tab === "ai") { /* loaded by the AI settings panel itself */ }
      else setPayments(await SubscriptionService.listPayments(tab === "pending" || tab === "approved" || tab === "rejected" ? tab : undefined));
    } catch (err) {
      flash(err.message || "Could not load. Please refresh.", "error");
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => { if (!cancelled) load(); });
    return () => { cancelled = true; };
  }, [load]);

  const approve = async (payment) => {
    const quoteText = payment.currency === "USD" && payment.quoted_ugx != null ? ` (${formatUgxCode(payment.quoted_ugx)} asked at the time)` : "";
    if (!window.confirm(`Approve ${amountText(payment)}${quoteText} from ${payment.payer_phone}?\nOnly approve after checking it on your mobile money statement.`)) return;
    setBusyId(payment.id);
    try {
      await SubscriptionService.approvePayment(payment.id);
      flash("Approved. The plan is active and the store or services are now live.");
      await load();
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setBusyId(null);
    }
  };

  const reject = async (payment) => {
    const note = window.prompt("Reason (kept for your records):", "Not found on statement");
    if (note === null) return;
    setBusyId(payment.id);
    try {
      await SubscriptionService.rejectPayment(payment.id, note);
      flash("Marked as not approved.");
      await load();
    } catch (err) {
      flash(err.message, "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mm-pl mm-pl-admin">
      <div className="mm-pl-head">
        <div>
          <span className="mm-pl-eyebrow">Admin</span>
          <h1>Plans and payments</h1>
        </div>
      </div>

      <Notice tone={notice?.tone}>{notice?.text}</Notice>

      <div className="mm-pl-tabs" role="tablist">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={tab === item.key}
            onClick={() => setTab(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading && <div className="mm-pl-empty">Loading…</div>}

      {!loading && (tab === "pending" || tab === "approved" || tab === "rejected") && (
        <>
          {payments.length === 0 && <div className="mm-pl-empty">Nothing here yet.</div>}
          <div className="mm-pl-admin-grid">
            {payments.map((payment) => (
              <article key={payment.id} className="mm-pl-admin-card">
                <div className="mm-pl-pay-row" style={{ border: 0, padding: 0 }}>
                  <div className="top">
                    <span className="amount">{amountText(payment)}</span>
                    <span className={`mm-pl-status is-${payment.status}`}>{PAYMENT_STATUS_LABEL[payment.status]}</span>
                  </div>
                  <QuoteLine payment={payment} />
                  <div className="meta">
                    <strong>{payment.plan_id.toUpperCase()}</strong> · {payment.period === "semester" ? "per semester" : "per month"}<br />
                    Phone: {payment.payer_phone}<br />
                    Transaction ID: <strong style={{ letterSpacing: "0.04em" }}>{payment.transaction_ref}</strong><br />
                    Paid to: {payment.payee_name} ({payment.payee_number})<br />
                    Sent: {formatDateTime(payment.created_at)}
                    {payment.admin_note && <><br />Note: {payment.admin_note}</>}
                  </div>
                </div>

                {payment.status === "pending" && (
                  <div className="actions" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="mm-pl-btn mm-pl-btn--dark"
                      disabled={busyId === payment.id}
                      onClick={() => approve(payment)}
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      className="mm-pl-btn mm-pl-btn--ghost"
                      disabled={busyId === payment.id}
                      onClick={() => reject(payment)}
                    >
                      Not found
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
          {tab === "pending" && payments.length > 0 && (
            <p className="mm-pl-note">
              Check each transaction ID against your MTN MoMo or Airtel statement before approving.
            </p>
          )}
        </>
      )}

      {!loading && tab === "plans" && (
        <div className="mm-pl-admin-grid">
          {plans.map((plan) => (
            <PlanEditor
              key={plan.id}
              plan={plan}
              onSaved={async (text) => {
                flash(text);
                await load();
              }}
              onError={(text) => flash(text, "error")}
            />
          ))}
        </div>
      )}

      {!loading && tab === "ai" && (
        <AiSettings
          onSaved={() => flash("AI assistant settings saved.")}
          onError={(text) => flash(text, "error")}
        />
      )}

      {!loading && tab === "payee" && payee && (
        <FxEditor onSaved={() => flash("Exchange rate settings saved.")} onError={(text) => flash(text, "error")} />
      )}

      {!loading && tab === "payee" && payee && (
        <PayeeEditor
          payee={payee}
          onSaved={async () => {
            flash("Payee details saved. New payments will use these.");
            await load();
          }}
          onError={(text) => flash(text, "error")}
        />
      )}
    </div>
  );
}

function PlanEditor({ plan, onSaved, onError }) {
  const [form, setForm] = useState(() => toForm(plan));
  const [saving, setSaving] = useState(false);

  const set = (name, value) => setForm((current) => ({ ...current, [name]: value }));

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await SubscriptionService.savePlan(plan.id, fromForm(form));
      await onSaved(`${plan.name} plan saved.`);
    } catch (err) {
      onError(err.message || "Could not save this plan.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="mm-pl-admin-card" onSubmit={save}>
      <h3>{plan.name}{plan.pro_badge && <span className="mm-pl-badge" style={{ marginLeft: 8 }}>Pro</span>}</h3>
      <p className="meta">Leave a limit blank to use the platform default. Enter 0 for no limit.</p>

      <div className="mm-pl-form-grid">
        <label>Name<input value={form.name} onChange={(e) => set("name", e.target.value)} required /></label>
        <label>Active
          <select value={form.is_active ? "yes" : "no"} onChange={(e) => set("is_active", e.target.value === "yes")}>
            <option value="yes">Shown to people</option>
            <option value="no">Hidden</option>
          </select>
        </label>
        <label className="wide">Tagline<input value={form.tagline} onChange={(e) => set("tagline", e.target.value)} /></label>
        <label>Price per month (US $)<input inputMode="decimal" value={form.monthly_price} onChange={(e) => set("monthly_price", e.target.value)} /><UgxHint usd={form.monthly_price} /></label>
        <label>Price per semester (US $)<input inputMode="decimal" value={form.semester_price} onChange={(e) => set("semester_price", e.target.value)} /><UgxHint usd={form.semester_price} /></label>
        <label>Products limit (0 = no limit)<input inputMode="numeric" value={form.products_limit} onChange={(e) => set("products_limit", e.target.value)} placeholder="default" /></label>
        <label>Services limit<input inputMode="numeric" value={form.services_limit} onChange={(e) => set("services_limit", e.target.value)} placeholder="default" /></label>
        <label>Upcoming events limit<input inputMode="numeric" value={form.events_limit} onChange={(e) => set("events_limit", e.target.value)} placeholder="default" /></label>
        <label>Insights days (blank = full history)<input inputMode="numeric" value={form.analytics_days} onChange={(e) => set("analytics_days", e.target.value)} /></label>
        <label>Featured store slots a month<input inputMode="numeric" value={form.featured_slots} onChange={(e) => set("featured_slots", e.target.value)} /></label>
        <label>AI questions a day<input inputMode="numeric" value={form.ai_help_per_day} onChange={(e) => set("ai_help_per_day", e.target.value)} /></label>
        <label className="wide">AI model for this plan (blank = Worker default)
          <input value={form.ai_model} onChange={(e) => set("ai_model", e.target.value)} placeholder="@cf/meta/llama-3.1-8b-instruct-fp8" autoCapitalize="none" spellCheck={false} />
        </label>
        <label>Featured event slots a month<input inputMode="numeric" value={form.featured_event_slots} onChange={(e) => set("featured_event_slots", e.target.value)} /></label>
        <label className="wide">What people see (one line each)
          <textarea value={form.highlights} onChange={(e) => set("highlights", e.target.value)} />
        </label>
      </div>

      <div className="mm-pl-check-row">
        <label><input type="checkbox" checked={form.pro_badge} onChange={(e) => set("pro_badge", e.target.checked)} /> Pro badge</label>
        <label><input type="checkbox" checked={form.store_site} onChange={(e) => set("store_site", e.target.checked)} /> Custom store site</label>
      </div>

      <button type="submit" className="mm-pl-btn mm-pl-btn--block" disabled={saving}>
        {saving ? "Saving…" : `Save ${plan.name}`}
      </button>
    </form>
  );
}

function UgxHint({ usd }) {
  const { rate } = useExchangeRate();
  const ugx = usdToUgx(toPrice(usd), rate);
  if (!ugx) return null;
  return <span className="mm-price__ugx" style={{ fontWeight: 600 }}>≈ {formatUgxCode(ugx)} at today's rate</span>;
}

// The exchange-rate numbers the site falls back on when the live rate can't be fetched
function FxEditor({ onSaved, onError }) {
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const { rate, source } = useExchangeRate();
  const errorRef = useRef(onError);
  useEffect(() => {
    errorRef.current = onError;
  });

  useEffect(() => {
    let live = true;
    SubscriptionService.getFxSettings()
      .then((values) => live && setForm(values))
      .catch((err) => errorRef.current(err.message || "Could not load the exchange rate settings."));
    return () => { live = false; };
  }, []);

  if (!form) return null;
  const set = (name, value) => setForm((current) => ({ ...current, [name]: value }));

  const save = async (event) => {
    event.preventDefault();
    const fallback = Number(form.fallback);
    const min = Number(form.min);
    const max = Number(form.max);
    if (![fallback, min, max].every((n) => Number.isFinite(n) && n > 0) || !(min < fallback && fallback < max)) {
      onError("Use positive numbers where the lowest is below the fallback and the fallback is below the highest.");
      return;
    }
    setSaving(true);
    try {
      await SubscriptionService.saveFxSettings({ fallback, min, max });
      onSaved();
    } catch (err) {
      onError(err.message || "Could not save.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="mm-pl-admin-card" onSubmit={save} style={{ maxWidth: 620, marginBottom: 14 }}>
      <h3>Exchange rate (US $ to UGX)</h3>
      <p className="meta">
        Prices are in dollars. The site looks up the live rate while people are online and shows the shilling amount
        beside the dollars. Right now it is using {rate ? Math.round(rate).toLocaleString("en-UG") : "…"} UGX per $1
        ({source === "live" ? "live" : source === "cached" ? "a saved rate" : "your fallback rate"}). The fallback applies
        only when the live rate can't be reached. Live rates outside the safe range are ignored.
      </p>
      <div className="mm-pl-form-grid">
        <label>Fallback rate (UGX per $1)<input inputMode="decimal" value={form.fallback} onChange={(e) => set("fallback", e.target.value)} /></label>
        <span />
        <label>Lowest safe rate<input inputMode="decimal" value={form.min} onChange={(e) => set("min", e.target.value)} /></label>
        <label>Highest safe rate<input inputMode="decimal" value={form.max} onChange={(e) => set("max", e.target.value)} /></label>
      </div>
      <button type="submit" className="mm-pl-btn mm-pl-btn--block" disabled={saving}>
        {saving ? "Saving…" : "Save exchange rate settings"}
      </button>
    </form>
  );
}

function PayeeEditor({ payee, onSaved, onError }) {
  const [form, setForm] = useState({
    name: payee.name,
    number: payee.number,
    method: payee.method,
    semesterMonths: String(payee.semesterMonths),
  });
  const [saving, setSaving] = useState(false);
  const set = (name, value) => setForm((current) => ({ ...current, [name]: value }));

  const save = async (event) => {
    event.preventDefault();
    if (!form.name.trim() || !form.number.trim()) {
      onError("Enter the name and number people should pay.");
      return;
    }
    setSaving(true);
    try {
      await SubscriptionService.savePayee({
        ...form,
        semesterMonths: Math.max(1, Number(form.semesterMonths) || 4),
      });
      await onSaved();
    } catch (err) {
      onError(err.message || "Could not save.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="mm-pl-admin-card" onSubmit={save} style={{ maxWidth: 620 }}>
      <h3>Where people send money</h3>
      <p className="meta">
        Use the name registered on the line exactly as it appears on the subscriber's confirmation screen.
        Changing this affects new payments only.
      </p>
      <div className="mm-pl-form-grid">
        <label className="wide">Registered name<input value={form.name} onChange={(e) => set("name", e.target.value)} required /></label>
        <label>Number<input inputMode="tel" value={form.number} onChange={(e) => set("number", e.target.value)} required /></label>
        <label>Network<input value={form.method} onChange={(e) => set("method", e.target.value)} placeholder="MTN MoMo" /></label>
        <label>Months in a semester<input inputMode="numeric" value={form.semesterMonths} onChange={(e) => set("semesterMonths", e.target.value)} /></label>
      </div>
      <button type="submit" className="mm-pl-btn mm-pl-btn--block" disabled={saving}>
        {saving ? "Saving…" : "Save payee details"}
      </button>
    </form>
  );
}

function toForm(plan) {
  return {
    name: plan.name || "",
    tagline: plan.tagline || "",
    is_active: plan.is_active,
    monthly_price: String(plan.monthly_price ?? 0),
    semester_price: String(plan.semester_price ?? 0),
    products_limit: plan.products_limit == null ? "" : String(plan.products_limit),
    services_limit: plan.services_limit == null ? "" : String(plan.services_limit),
    events_limit: plan.events_limit == null ? "" : String(plan.events_limit),
    analytics_days: plan.analytics_days == null ? "" : String(plan.analytics_days),
    featured_slots: String(plan.featured_slots ?? 0),
    featured_event_slots: String(plan.featured_event_slots ?? 0),
    ai_help_per_day: String(plan.ai_help_per_day ?? 5),
    ai_model: plan.ai_model || "",
    store_site: plan.store_site,
    pro_badge: plan.pro_badge,
    highlights: (plan.highlights || []).join("\n"),
  };
}

function toNumberOrNull(value) {
  const text = String(value ?? "").trim();
  if (text === "") return null;
  const number = Math.max(0, Math.floor(Number(text.replace(/,/g, ""))));
  return Number.isFinite(number) ? number : null;
}

// Dollars with cents, never negative
function toPrice(value) {
  const number = Number(String(value ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(number) && number > 0 ? Math.round(number * 100) / 100 : 0;
}

function fromForm(form) {
  return {
    name: form.name.trim(),
    tagline: form.tagline.trim(),
    is_active: form.is_active,
    monthly_price: toPrice(form.monthly_price),
    semester_price: toPrice(form.semester_price),
    products_limit: toNumberOrNull(form.products_limit),
    services_limit: toNumberOrNull(form.services_limit),
    events_limit: toNumberOrNull(form.events_limit),
    analytics_days: toNumberOrNull(form.analytics_days),
    featured_slots: toNumberOrNull(form.featured_slots) ?? 0,
    featured_event_slots: toNumberOrNull(form.featured_event_slots) ?? 0,
    ai_help_per_day: toNumberOrNull(form.ai_help_per_day) ?? 0,
    ai_model: form.ai_model.trim() || null,
    store_site: form.store_site,
    pro_badge: form.pro_badge,
    highlights: form.highlights.split("\n").map((line) => line.trim()).filter(Boolean),
  };
}

const AI_KEYS = ["ai_enabled", "ai_daily_budget", "ai_max_reply_tokens", "ai_help_text"];

function AiSettings({ onSaved, onError }) {
  const [form, setForm] = useState(null);
  const [summary, setSummary] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const values = await Promise.all(AI_KEYS.map((key) => SettingsService.getSetting(key)));
        const loaded = Object.fromEntries(AI_KEYS.map((key, i) => [key, values[i]]));
        if (live) setForm({ ...loaded, ai_enabled: loaded.ai_enabled !== "false" });
        const stats = await AiService.getSummary().catch(() => null);
        if (live) setSummary(stats);
      } catch (err) {
        if (live) onError(err.message || "Could not load the AI settings.");
      }
    })();
    return () => { live = false; };
    // load once; onError is a new function on every render of the parent
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!form) return <p className="meta">Loading…</p>;

  const set = (name, value) => setForm((current) => ({ ...current, [name]: value }));

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await SettingsService.updateSetting("ai_enabled", form.ai_enabled ? "true" : "false");
      await SettingsService.updateSetting("ai_daily_budget", String(Math.max(0, Math.floor(Number(form.ai_daily_budget) || 0))));
      await SettingsService.updateSetting("ai_max_reply_tokens", String(Math.min(800, Math.max(50, Math.floor(Number(form.ai_max_reply_tokens) || 300)))));
      await SettingsService.updateSetting("ai_help_text", form.ai_help_text);
      onSaved();
    } catch (err) {
      onError(err.message || "Could not save the AI settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="mm-pl-admin-card" onSubmit={save}>
      <h3>AI assistant</h3>
      <p className="meta">Each plan's daily question allowance is set in "Plans and prices". Changes here apply within a minute.</p>

      {summary && (
        <div className="mm-pl-summary" style={{ marginBottom: 14 }}>
          <div><span>Questions today</span><span>{summary.today}</span></div>
          <div><span>People today</span><span>{summary.people_today}</span></div>
          <div><span>Last 7 days</span><span>{summary.last7}</span></div>
          <div><span>Average size (tokens)</span><span>{summary.avg_tokens || "not measured yet"}</span></div>
        </div>
      )}

      <div className="mm-pl-form-grid">
        <label>Assistant
          <select value={form.ai_enabled ? "on" : "off"} onChange={(e) => set("ai_enabled", e.target.value === "on")}>
            <option value="on">On</option>
            <option value="off">Off (stops all answers)</option>
          </select>
        </label>
        <label>Daily budget, all users (0 = none)
          <input inputMode="numeric" value={form.ai_daily_budget} onChange={(e) => set("ai_daily_budget", e.target.value)} />
        </label>
        <label>Longest reply (50 to 800 tokens)
          <input inputMode="numeric" value={form.ai_max_reply_tokens} onChange={(e) => set("ai_max_reply_tokens", e.target.value)} />
        </label>
        <label className="wide">What the assistant knows about MAK MART
          <textarea rows={14} value={form.ai_help_text} onChange={(e) => set("ai_help_text", e.target.value)} />
        </label>
      </div>
      <p className="meta">Plan names, prices and features are added automatically from your plans. Don't put prices in this text.</p>
      <button type="submit" className="mm-pl-btn" disabled={saving}>{saving ? "Saving…" : "Save AI settings"}</button>
    </form>
  );
}

export default AdminPlans;