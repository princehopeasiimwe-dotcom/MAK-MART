import { useEffect, useMemo, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Check, Copy, X } from "lucide-react";

import useAuth from "../../hooks/useAuth";
import SubscriptionService from "../../services/subscriptionService";
import { formatUGX } from "../../utils/currency";
import { periodLabel, periodMonths, cleanPhone, cleanTransactionRef } from "../../utils/payments";
import "../../styles/plans.css";

const STEPS = [
  { key: "plan", label: "Plan" },
  { key: "pay", label: "Pay" },
  { key: "proof", label: "Confirm" },
  { key: "send", label: "Send" },
];

// Guided checkout. Each step must be completed before the next one opens,
// and the payee details are only shown in step 2, after the person has read
// the instructions for paying safely.
function Checkout() {
  const { planId } = useParams();
  const [params] = useSearchParams();
  const period = params.get("period") === "semester" ? "semester" : "month";
  const { isAuthenticated, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [plan, setPlan] = useState(null);
  const [payee, setPayee] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [step, setStep] = useState(0);
  const [phone, setPhone] = useState("");
  const [ref, setRef] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [requestId, setRequestId] = useState(null);
  const [copied, setCopied] = useState("");

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [plans, payeeInfo] = await Promise.all([
          SubscriptionService.listPlans(),
          SubscriptionService.getPayee(),
        ]);
        if (!alive) return;
        setPlan(plans.find((item) => item.id === planId) || null);
        setPayee(payeeInfo);
      } catch (err) {
        if (alive) setLoadError(err.message || "Could not load checkout. Please refresh.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [planId]);

  const amount = useMemo(() => {
    if (!plan) return 0;
    return period === "semester" ? plan.semester_price : plan.monthly_price;
  }, [plan, period]);

  const months = periodMonths(period, payee?.semesterMonths || 4);
  const payeeReady = Boolean(payee?.name && payee?.number);

  if (!authLoading && !isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  const close = () => navigate("/plans");

  const copy = async (value, label) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied(""), 1800);
    } catch {
      setCopied("");
    }
  };

  const submit = async () => {
    setFormError("");
    setSubmitting(true);
    try {
      const id = await SubscriptionService.submitPayment({
        planId: plan.id,
        period,
        phone: cleanPhone(phone),
        transactionRef: cleanTransactionRef(ref),
      });
      setRequestId(id);
    } catch (err) {
      setFormError(err.message || "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const goNextFromProof = () => {
    setFormError("");
    if (cleanPhone(phone).replace("+", "").length < 9) {
      setFormError("Enter the phone number you paid from, for example 0770 123 456.");
      return;
    }
    if (!/^[A-Za-z0-9]{6,30}$/.test(cleanTransactionRef(ref))) {
      setFormError("Enter the transaction ID from your payment message. It is 6 to 30 letters or numbers.");
      return;
    }
    setStep(3);
  };

  // ---------- page states ----------
  if (loading || authLoading) {
    return (
      <div className="mm-pl mm-pl-stage">
        <div className="mm-pl-panel"><div className="mm-pl-success">Loading checkout…</div></div>
      </div>
    );
  }

  if (loadError || !plan || plan.monthly_price === 0) {
    return (
      <div className="mm-pl mm-pl-stage" role="dialog" aria-modal="true">
        <div className="mm-pl-panel">
          <div className="mm-pl-step">
            <h2>We couldn't open this plan</h2>
            <p>{loadError || "This plan is not available for payment right now."}</p>
          </div>
          <div className="mm-pl-footer">
            <button type="button" className="mm-pl-btn" onClick={close}>Back to plans</button>
          </div>
        </div>
      </div>
    );
  }

  if (requestId) {
    return (
      <div className="mm-pl mm-pl-stage" role="dialog" aria-modal="true">
        <div className="mm-pl-panel">
          <div className="mm-pl-success">
            <div className="seal" aria-hidden="true"><Check size={30} /></div>
            <h2>Thank you, your request is in</h2>
            <p style={{ color: "var(--pl-muted)", margin: "10px 0 16px", lineHeight: 1.55 }}>
              MAK MART will check the payment against our statement. Your {plan.name} plan starts as soon as it is approved,
              usually within a few hours. You don't need to pay again.
            </p>
            <div className="mm-pl-next" style={{ margin: 0, textAlign: "left" }}>
              <strong>Next:</strong> keep your payment message until your plan shows as active on the Plans page.
            </div>
          </div>
          <div className="mm-pl-footer">
            <button type="button" className="mm-pl-btn" onClick={close}>Back to plans</button>
          </div>
        </div>
      </div>
    );
  }

  const stepTitle = ["Confirm your plan", "Send the payment", "Confirm your payment", "Review and send"][step];
  const stepIntro = [
    "Check the plan and price before you pay anything.",
    "Pay from your own phone. Follow each step below and check the name before you enter your PIN.",
    "Tell us which phone you paid from and the transaction ID from the confirmation message.",
    "Make sure everything is right. Once sent, we'll check it and activate your plan.",
  ][step];

  const nextHint = [
    <>Next: you'll see the number to pay and the steps to follow.</>,
    <>Next: you'll enter your phone number and the transaction ID from the SMS.</>,
    <>Next: you'll review everything before anything is sent.</>,
    <>Next: MAK MART checks the payment and activates your plan.</>,
  ][step];

  return (
    <div className="mm-pl mm-pl-stage" role="dialog" aria-modal="true" aria-labelledby="checkout-title">
      <div className="mm-pl-panel">
        <div className="mm-pl-panel-head">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
            <div>
              <span className="mm-pl-eyebrow">Checkout · {plan.name}</span>
              <h1 id="checkout-title">{stepTitle}</h1>
            </div>
            <button
              type="button"
              className="mm-pl-btn mm-pl-btn--ghost"
              style={{ minHeight: 40, minWidth: 40, padding: 0, width: 40 }}
              onClick={close}
              aria-label="Close checkout"
            >
              <X size={18} />
            </button>
          </div>

          <ol className="mm-pl-rail" aria-label="Checkout steps">
            {STEPS.map((item, index) => {
              const state = index < step ? "is-done" : index === step ? "is-active" : "";
              return (
                <li key={item.key} className={state} aria-current={index === step ? "step" : undefined}>
                  <span className="dot">{index < step ? <Check size={14} /> : index + 1}</span>
                  {item.label}
                </li>
              );
            })}
          </ol>
        </div>

        {step === 0 && (
          <>
            <div className="mm-pl-step">
              <p>{stepIntro}</p>
              <div className="mm-pl-summary">
                <div><span>Plan</span><span>{plan.name}</span></div>
                <div><span>Period</span><span>{periodLabel(period)}</span></div>
                <div><span>Covers</span><span>{months} {months === 1 ? "month" : "months"}</span></div>
                <div className="total"><span>Amount to pay</span><span>{formatUGX(amount)}</span></div>
              </div>
            </div>
            <div className="mm-pl-next">{nextHint[0]}</div>
            <div className="mm-pl-footer">
              <button type="button" className="mm-pl-btn mm-pl-btn--ghost" onClick={close}>Not now</button>
              <button
                type="button"
                className="mm-pl-btn"
                onClick={() => setStep(1)}
                disabled={!payeeReady}
              >
                Continue to payment
              </button>
            </div>
            {!payeeReady && (
              <div className="mm-pl-error" role="alert" style={{ marginTop: 0 }}>
                Payments are being set up. Please check back shortly.
              </div>
            )}
          </>
        )}

        {step === 1 && (
          <>
            <div className="mm-pl-step">
              <p>{stepIntro}</p>

              <div className="mm-pl-payee">
                <small>Send {formatUGX(amount)} to</small>
                <strong>{payee.name}</strong>
                <div className="number">{payee.number}</div>
                <span style={{ fontSize: 13, color: "var(--pl-muted)" }}>via {payee.method}</span>
                <div>
                  <button type="button" className="mm-pl-btn mm-pl-btn--ghost" onClick={() => copy(payee.number, "number")}>
                    <Copy size={15} /> {copied === "number" ? "Number copied" : "Copy number"}
                  </button>
                </div>
              </div>

              <ol className="mm-pl-checks" style={{ paddingLeft: 0 }}>
                <li><span>1</span><span>Open {payee.method} on the phone you'll pay from.</span></li>
                <li><span>2</span><span>Choose Send Money, then enter the number above.</span></li>
                <li><span>3</span><span>Check the name on the screen says <strong>{payee.name}</strong>. If it doesn't, stop and don't pay.</span></li>
                <li><span>4</span><span>Enter exactly {formatUGX(amount)} and confirm with your PIN.</span></li>
                <li><span>5</span><span>Keep the confirmation SMS. It has the transaction ID you'll need next.</span></li>
              </ol>

              <p style={{ fontSize: 13, color: "var(--pl-terra-dark)", fontWeight: 700 }}>
                MAK MART will never ask for your PIN.
              </p>
            </div>
            <div className="mm-pl-next">
              <strong>Next:</strong> after you've paid, you'll confirm your phone number and transaction ID.
            </div>
            <div className="mm-pl-footer">
              <button type="button" className="mm-pl-btn mm-pl-btn--ghost" onClick={() => setStep(0)}>Back</button>
              <button type="button" className="mm-pl-btn" onClick={() => setStep(2)}>I have paid, continue</button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="mm-pl-step">
              <p>{stepIntro}</p>

              <div className="mm-pl-field">
                <label htmlFor="pay-phone">Phone number you paid from</label>
                <input
                  id="pay-phone"
                  className="mm-pl-input"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="0770 123 456"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                />
                <small>The number on the mobile money account that sent the money.</small>
              </div>

              <div className="mm-pl-field">
                <label htmlFor="pay-ref">Transaction ID</label>
                <input
                  id="pay-ref"
                  className="mm-pl-input"
                  autoCapitalize="characters"
                  placeholder="for example MP241215ABC123"
                  value={ref}
                  onChange={(event) => setRef(event.target.value.toUpperCase())}
                />
                <small>Find it in the confirmation SMS, usually labelled "TxID" or "Transaction ID".</small>
              </div>
            </div>

            {formError && <div className="mm-pl-error" role="alert">{formError}</div>}

            <div className="mm-pl-next">
              <strong>Next:</strong> you'll review these details before anything is sent.
            </div>
            <div className="mm-pl-footer">
              <button type="button" className="mm-pl-btn mm-pl-btn--ghost" onClick={() => setStep(1)}>Back</button>
              <button type="button" className="mm-pl-btn" onClick={goNextFromProof}>Review</button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <div className="mm-pl-step">
              <p>{stepIntro}</p>
              <div className="mm-pl-summary">
                <div><span>Plan</span><span>{plan.name} · {periodLabel(period)}</span></div>
                <div><span>Paid to</span><span>{payee.name}</span></div>
                <div><span>Phone you paid from</span><span>{cleanPhone(phone)}</span></div>
                <div><span>Transaction ID</span><span>{cleanTransactionRef(ref)}</span></div>
                <div className="total"><span>Amount</span><span>{formatUGX(amount)}</span></div>
              </div>
            </div>

            {formError && <div className="mm-pl-error" role="alert">{formError}</div>}

            <div className="mm-pl-next">{nextHint[3]}</div>
            <div className="mm-pl-footer">
              <button type="button" className="mm-pl-btn mm-pl-btn--ghost" onClick={() => setStep(2)} disabled={submitting}>
                Back
              </button>
              <button type="button" className="mm-pl-btn" onClick={submit} disabled={submitting}>
                {submitting ? "Sending…" : "Send payment request"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default Checkout;
