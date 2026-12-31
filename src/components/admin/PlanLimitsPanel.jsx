import { useEffect, useState } from "react";
import SubscriptionService from "../../services/subscriptionService";

// One box per plan: how many products an account on that plan may list.
// Saved straight into the plan itself, so it matches Admin > Plans.
function PlanLimitsPanel() {
  const [plans, setPlans] = useState([]);
  const [values, setValues] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    SubscriptionService.listAllPlans()
      .then((rows) => {
        setPlans(rows);
        setValues(
          Object.fromEntries(
            rows.map((plan) => [plan.id, plan.products_limit == null ? "" : String(plan.products_limit)])
          )
        );
      })
      .catch((err) => setError(err.message || "Could not load the plans."))
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    setSaving(true);
    setMessage("");
    setError("");
    try {
      for (const plan of plans) {
        const raw = String(values[plan.id] ?? "").trim();
        const next = raw === "" ? null : Math.max(0, parseInt(raw, 10) || 0);
        if (next !== plan.products_limit) {
          await SubscriptionService.savePlan(plan.id, { products_limit: next });
        }
      }
      const fresh = await SubscriptionService.listAllPlans();
      setPlans(fresh);
      setMessage("Product limits saved.");
    } catch (err) {
      setError(err.message || "Could not save the limits.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p>Loading plans...</p>;
  if (!plans.length) return null;

  return (
    <div className="vendor-form" style={{ marginBottom: 24 }}>
      <h2 style={{ marginTop: 0 }}>Products allowed on each plan</h2>
      <p className="field-hint">
        How many products an account may list, by plan. Enter 0 for no limit. Leave a box empty to use the
        fallback number further down. Accounts already above a limit keep what they have but cannot add more.
      </p>
      {message && <div className="form-success">{message}</div>}
      {error && <div className="form-error">{error}</div>}

      {plans.map((plan) => (
        <div className="form-group" key={plan.id}>
          <label htmlFor={`plan-limit-${plan.id}`}>
            {plan.name}
            {plan.is_active ? "" : " (hidden)"}
          </label>
          <input
            id={`plan-limit-${plan.id}`}
            type="number"
            min="0"
            inputMode="numeric"
            value={values[plan.id] ?? ""}
            onChange={(event) => setValues((current) => ({ ...current, [plan.id]: event.target.value }))}
            placeholder="fallback"
          />
        </div>
      ))}

      <button className="primary-button" type="button" onClick={save} disabled={saving}>
        {saving ? "Saving..." : "Save product limits"}
      </button>
    </div>
  );
}

export default PlanLimitsPanel;