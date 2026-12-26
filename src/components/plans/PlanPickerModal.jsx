import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";

import SubscriptionService from "../../services/subscriptionService";
import { formatUSD, formatUSD } from "../../utils/currency";
import { formatDate } from "../../utils/formatters";
import { semesterSavingPercent } from "../../utils/payments";
import ProBadge from "../common/ProBadge";
import PlanCheckout from "./PlanCheckout";
import "../../styles/plans.css";

// The plan menu. Two modes:
//  - "required": shown right after a vendor / provider signs up. It can't be
//    dismissed; the person must choose Free or a paid plan first.
//  - "browse": opened by tapping the plan in the dashboard. It can be closed.
function PlanPickerModal({ mode = "browse", status, onClose, onChanged }) {
  const [plans, setPlans] = useState([]);
  const [payee, setPayee] = useState(null);
  const [period, setPeriod] = useState("month");
  const [checkoutPlan, setCheckoutPlan] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const required = mode === "required";
  // "current" only once the person has actually chosen something
  const currentPlanId = status?.subscription?.plan_id
    || (status?.choice === "free" || status?.choice === "legacy" ? "free" : null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [planList, payeeInfo] = await Promise.all([
          SubscriptionService.listPlans(),
          SubscriptionService.getPayee().catch(() => ({ name: "", number: "", semesterMonths: 4 })),
        ]);
        if (!alive) return;
        setPlans(planList);
        setPayee(payeeInfo);
      } catch (err) {
        if (alive) setError(err.message || "Could not load the plans. Please refresh.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Escape closes the menu when it's optional
  useEffect(() => {
    if (required) return undefined;
    const onKey = (event) => event.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [required, onClose]);

  const popularId = useMemo(() => plans.find((plan) => plan.monthly_price > 0)?.id, [plans]);
  const bestSaving = useMemo(
    () => Math.max(0, ...plans.map((plan) => semesterSavingPercent(plan, payee?.semesterMonths || 4))),
    [plans, payee]
  );

  const chooseFree = async () => {
    setBusy(true);
    setError("");
    try {
      await SubscriptionService.chooseFreePlan();
      await onChanged?.();
    } catch (err) {
      setError(err.message || "Could not choose the Free plan. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  if (checkoutPlan) {
    return (
      <div className="mm-pl mm-pl-stage" role="dialog" aria-modal="true" aria-labelledby="plan-checkout-title">
        <PlanCheckout
          plan={checkoutPlan.plan}
          period={checkoutPlan.period}
          payee={payee}
          onBack={() => setCheckoutPlan(null)}
          onClose={required ? () => setCheckoutPlan(null) : onClose}
          onSubmitted={async () => {
            await onChanged?.();
            onClose?.();
          }}
        />
      </div>
    );
  }

  const title = required ? "Choose your plan" : "Your MAK MART plan";
  const intro = required
    ? "Your store is almost ready. Pick a plan to continue. You can start on Free and upgrade later."
    : "Change your plan any time. Your store keeps the features listed on the plan you pay for.";

  return (
    <div className="mm-pl mm-pl-stage" role="dialog" aria-modal="true" aria-labelledby="plan-picker-title">
      <div className="mm-pl-panel mm-pl-panel--wide">
        <div className="mm-pl-panel-head" style={{ paddingBottom: 18 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
            <div>
              <span className="mm-pl-eyebrow">Subscribe and become a vendor</span>
              <h1 id="plan-picker-title" style={{ fontSize: 30 }}>{title}</h1>
              <p style={{ color: "var(--pl-muted)", fontSize: 14.5, marginTop: 6, lineHeight: 1.5 }}>{intro}</p>
            </div>
            {!required && (
              <button
                type="button"
                className="mm-pl-btn mm-pl-btn--ghost"
                style={{ minHeight: 40, minWidth: 40, padding: 0, width: 40 }}
                onClick={onClose}
                aria-label="Close plans"
              >
                <X size={18} />
              </button>
            )}
          </div>

          <div className="mm-pl-toggle" role="group" aria-label="Billing period" style={{ margin: "16px 0 0" }}>
            <button type="button" aria-pressed={period === "month"} onClick={() => setPeriod("month")}>
              Monthly
            </button>
            <button type="button" aria-pressed={period === "semester"} onClick={() => setPeriod("semester")}>
              Per semester
              {bestSaving > 0 && <small>save up to {bestSaving}%</small>}
            </button>
          </div>

          {required && status?.latestPayment?.status === "rejected" && (
            <div className="mm-pl-error" role="alert" style={{ margin: "14px 0 0" }}>
              Your last payment was not approved. Check the transaction ID and try again, or choose Free.
            </div>
          )}
        </div>

        {error && <div className="mm-pl-error" role="alert" style={{ margin: "0 24px 12px" }}>{error}</div>}

        <div style={{ padding: "0 24px 24px" }}>
          {loading ? (
            <div className="mm-pl-empty">Loading plans…</div>
          ) : (
            <div className="mm-pl-grid" style={{ marginTop: 0 }}>
              {plans.map((plan) => {
                const isFree = plan.monthly_price === 0;
                const price = period === "semester" ? plan.semester_price : plan.monthly_price;
                const saving = semesterSavingPercent(plan, payee?.semesterMonths || 4);
                const isCurrent = plan.id === currentPlanId;
                const isPopular = plan.id === popularId;
                const cardClass = ["mm-pl-card", isPopular && "mm-pl-card--featured", plan.pro_badge && "mm-pl-card--pro"]
                  .filter(Boolean)
                  .join(" ");

                return (
                  <article key={plan.id} className={cardClass}>
                    {isPopular && <span className="mm-pl-ribbon">Most chosen</span>}
                    <div>
                      <h2>
                        {plan.name}
                        <ProBadge show={plan.pro_badge} />
                      </h2>
                      <p className="mm-pl-tagline">{plan.tagline}</p>
                    </div>

                    <div className="mm-pl-price">
                      <strong>{isFree ? "Free" : formatUSD(price)}</strong>
                      {!isFree && <span>{period === "semester" ? "per semester" : "per month"}</span>}
                    </div>

                    {!isFree && period === "semester" && saving > 0 && (
                      <span className="mm-pl-saving">Save {saving}% against monthly</span>
                    )}

                    <ul className="mm-pl-list">
                      {(plan.highlights || []).map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>

                    {isFree ? (
                      isCurrent ? (
                        <button type="button" className="mm-pl-btn mm-pl-btn--ghost" disabled>Your current plan</button>
                      ) : required ? (
                        <button type="button" className="mm-pl-btn mm-pl-btn--ghost" onClick={chooseFree} disabled={busy}>
                          {busy ? "Saving…" : "Continue with Free"}
                        </button>
                      ) : (
                        <button type="button" className="mm-pl-btn mm-pl-btn--ghost" disabled>Included with every account</button>
                      )
                    ) : isCurrent && status?.subscription ? (
                      <button type="button" className="mm-pl-btn mm-pl-btn--ghost" disabled>
                        Active until {formatDate(status.subscription.period_end)}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={isPopular ? "mm-pl-btn" : "mm-pl-btn mm-pl-btn--dark"}
                        disabled={price <= 0 || status?.pending}
                        onClick={() => setCheckoutPlan({ plan, period })}
                      >
                        {price <= 0
                          ? "Price coming soon"
                          : status?.pending
                          ? "Payment awaiting approval"
                          : `Subscribe to ${plan.name}`}
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default PlanPickerModal;
