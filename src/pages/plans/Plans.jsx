import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Check } from "lucide-react";

import useAuth from "../../hooks/useAuth";
import SubscriptionService from "../../services/subscriptionService";
import { formatUGX } from "../../utils/currency";
import { formatDate } from "../../utils/formatters";
import { semesterSavingPercent } from "../../utils/payments";
import ProBadge from "../../components/common/ProBadge";
import "../../styles/plans.css";

function Plans() {
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const [plans, setPlans] = useState([]);
  const [subscription, setSubscription] = useState(null);
  const [payee, setPayee] = useState({ semesterMonths: 4 });
  const [period, setPeriod] = useState("month");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [planList, payeeInfo, mine] = await Promise.all([
          SubscriptionService.listPlans(),
          SubscriptionService.getPayee().catch(() => ({ semesterMonths: 4 })),
          user?.id ? SubscriptionService.getMySubscription(user.id) : Promise.resolve(null),
        ]);
        if (!alive) return;
        setPlans(planList);
        setPayee(payeeInfo);
        setSubscription(mine);
      } catch (err) {
        if (alive) setError(err.message || "Could not load the plans. Please refresh.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [user?.id]);

  // The first paid plan is marked as the popular choice
  const popularId = useMemo(() => plans.find((plan) => plan.monthly_price > 0)?.id, [plans]);

  // The biggest semester saving shown on the toggle, worked out from the prices
  const bestSaving = useMemo(
    () => Math.max(0, ...plans.map((plan) => semesterSavingPercent(plan, payee.semesterMonths))),
    [plans, payee.semesterMonths]
  );

  const currentPlanId = subscription?.plan_id || "free";

  const choose = (plan) => {
    if (!isAuthenticated) {
      navigate("/login", { state: { from: `/plans/checkout/${plan.id}?period=${period}` } });
      return;
    }
    navigate(`/plans/checkout/${plan.id}?period=${period}`);
  };

  return (
    <div className="mm-pl">
      <div className="mm-pl-rule" />
      <div className="mm-pl-wrap">
        <header className="mm-pl-hero">
          <span className="mm-pl-eyebrow">MAK MART plans</span>
          <h1>Grow your campus business</h1>
          <p>Buying stays free on every plan. Upgrade only when you need more room to sell, promote and run events.</p>

          <div className="mm-pl-toggle" role="group" aria-label="Billing period">
            <button type="button" aria-pressed={period === "month"} onClick={() => setPeriod("month")}>
              Monthly
            </button>
            <button type="button" aria-pressed={period === "semester"} onClick={() => setPeriod("semester")}>
              Per semester
              {bestSaving > 0 && <small>save up to {bestSaving}%</small>}
            </button>
          </div>

          {subscription && (
            <p style={{ marginTop: 14, fontSize: 14 }}>
              You're on <strong>{plans.find((p) => p.id === subscription.plan_id)?.name || "a paid plan"}</strong>
              {" "}until {formatDate(subscription.period_end)}.
            </p>
          )}
        </header>

        {error && <div className="mm-pl-error" role="alert">{error}</div>}

        {loading ? (
          <div className="mm-pl-empty">Loading plans…</div>
        ) : (
          <div className="mm-pl-grid">
            {plans.map((plan) => {
              const isFree = plan.monthly_price === 0;
              const price = period === "semester" ? plan.semester_price : plan.monthly_price;
              const saving = semesterSavingPercent(plan, payee.semesterMonths);
              const isCurrent = plan.id === currentPlanId;
              const isPopular = plan.id === popularId;
              const cardClass = [
                "mm-pl-card",
                isPopular && "mm-pl-card--featured",
                plan.pro_badge && "mm-pl-card--pro",
              ]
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
                    <strong>{isFree ? "Free" : formatUGX(price)}</strong>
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

                  {isCurrent ? (
                    <button type="button" className="mm-pl-btn mm-pl-btn--ghost" disabled>
                      <Check size={16} /> Your current plan
                    </button>
                  ) : isFree ? (
                    <button type="button" className="mm-pl-btn mm-pl-btn--ghost" disabled>
                      Included with every account
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={isPopular ? "mm-pl-btn" : "mm-pl-btn mm-pl-btn--olive"}
                      onClick={() => choose(plan)}
                      disabled={price <= 0}
                    >
                      {price > 0 ? `Choose ${plan.name}` : "Price coming soon"}
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        )}

        <p className="mm-pl-note">
          Payments go directly by mobile money. Your plan starts once MAK MART confirms your payment, usually within a few hours.{" "}
          <Link to="/marketplace" style={{ color: "var(--pl-terra)", fontWeight: 700 }}>Back to the marketplace</Link>
        </p>
      </div>
    </div>
  );
}

export default Plans;
