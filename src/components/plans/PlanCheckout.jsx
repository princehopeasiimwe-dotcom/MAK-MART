import { useMemo, useState } from "react";
import { Check, Copy, X } from "lucide-react";

import SubscriptionService from "../../services/subscriptionService";
import { formatUgxCode, formatUSD, usdToUgx } from "../../utils/currency";
import useExchangeRate from "../../services/fxService";
import PriceTag from "./PriceTag";
import { periodLabel, periodMonths, cleanPhone, cleanTransactionRef } from "../../utils/payments";
import SpotlightTour from "./SpotlightTour";
import "../../styles/plans.css";

const SEEN_KEY = "mm_payment_tour_seen";

function tourAlreadySeen() {
  try {
    return sessionStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

// Payment screen for a paid plan. A short spotlight walkthrough runs first
// (one feature lit at a time), then the person pays on their own phone and
// sends us the transaction ID.
function PlanCheckout({ plan, period, payee, onBack, onClose, onSubmitted }) {
  const [phone, setPhone] = useState("");
  const [ref, setRef] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [requestId, setRequestId] = useState(null);
  const [copied, setCopied] = useState(false);
  const [tourOpen, setTourOpen] = useState(() => !tourAlreadySeen());

  const amount = useMemo(
    () => (period === "semester" ? plan.semester_price : plan.monthly_price),
    [plan, period]
  );
  const { rate, source } = useExchangeRate();
  const quote = usdToUgx(amount, rate);
  const months = periodMonths(period, payee?.semesterMonths || 4);
  const payeeReady = Boolean(payee?.name && payee?.number);

  const tourSteps = [
    {
      target: "amount",
      title: "Your total",
      text: `This is the exact amount for ${plan.name}, ${periodLabel(period)}. MAK MART sets it, so it can't be changed.`,
    },
    {
      target: "payee",
      title: "Who you pay",
      text: `Send the money to this name and number${payee?.method ? ` on ${payee.method}` : ""}. Tap Copy so you don't mistype it.`,
    },
    {
      target: "howto",
      title: "Check before you pay",
      text: "On your phone's confirmation screen the name must match. If it doesn't, stop. We never ask for your PIN.",
    },
    {
      target: "proof",
      title: "Tell us you've paid",
      text: "After paying, enter the phone you paid from and the transaction ID from the SMS.",
    },
    {
      target: "send",
      title: "Send for approval",
      text: "Tap Send. We check our statement, then your plan and your store go live.",
    },
  ];

  const closeTour = () => {
    try {
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* the tour simply shows again next time */
    }
    setTourOpen(false);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(payee.number);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const submit = async () => {
    setFormError("");

    if (cleanPhone(phone).replace("+", "").length < 9) {
      setFormError("Enter the phone number you paid from, for example 0770 123 456.");
      return;
    }
    if (!/^[A-Za-z0-9]{6,30}$/.test(cleanTransactionRef(ref))) {
      setFormError("Enter the transaction ID from your payment message. It is 6 to 30 letters or numbers.");
      return;
    }

    setSubmitting(true);
    try {
      const id = await SubscriptionService.submitPayment({
        planId: plan.id,
        period,
        phone: cleanPhone(phone),
        transactionRef: cleanTransactionRef(ref),
        fxRate: rate,
      });
      setRequestId(id);
    } catch (err) {
      setFormError(err.message || "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (requestId) {
    return (
      <div className="mm-pl-panel">
        <div className="mm-pl-success">
          <div className="seal" aria-hidden="true"><Check size={30} /></div>
          <h2>Thank you, your request is in</h2>
          <p style={{ color: "var(--pl-muted)", margin: "10px 0 16px", lineHeight: 1.55 }}>
            MAK MART checks the payment against our statement. Your {plan.name} plan and your store go live as soon as
            it is approved, usually within a few hours. You don't need to pay again.
          </p>
          <div className="mm-pl-next" style={{ margin: 0, textAlign: "left" }}>
            <strong>Next:</strong> you can use your dashboard now. Your plan shows at the top once it is approved.
          </div>
        </div>
        <div className="mm-pl-footer">
          <button type="button" className="mm-pl-btn" onClick={onSubmitted}>Go to my dashboard</button>
        </div>
      </div>
    );
  }

  return (
    <div className="mm-pl-panel">
      <div className="mm-pl-panel-head">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
          <div>
            <span className="mm-pl-eyebrow">Checkout · {plan.name}</span>
            <h1 id="plan-checkout-title">Pay for {plan.name}</h1>
          </div>
          <button
            type="button"
            className="mm-pl-btn mm-pl-btn--ghost"
            style={{ minHeight: 40, minWidth: 40, padding: 0, width: 40 }}
            onClick={onClose}
            aria-label="Close checkout"
          >
            <X size={18} />
          </button>
        </div>
        <button
          type="button"
          onClick={() => setTourOpen(true)}
          style={{ background: "none", border: 0, padding: "8px 0 0", color: "var(--pl-pink)", fontWeight: 800, fontSize: 13.5, cursor: "pointer", fontFamily: "inherit" }}
        >
          Show me how
        </button>
      </div>

      <div className="mm-pl-body">
        <section className="mm-pl-section" data-tour="amount">
          <h3>Your plan</h3>
          <div className="mm-pl-summary">
            <div><span>Plan</span><span>{plan.name}</span></div>
            <div><span>Period</span><span>{periodLabel(period)}</span></div>
            <div><span>Covers</span><span>{months} {months === 1 ? "month" : "months"}</span></div>
            <div className="total"><span>Amount to pay</span><span style={{ textAlign: "right" }}><PriceTag usd={amount} align="right" /></span></div>
          </div>
        </section>

        <section className="mm-pl-section mm-pl-payee" data-tour="payee">
          <small>Send {quote != null ? formatUgxCode(quote) : formatUSD(amount)} to</small>
          {payeeReady ? (
            <>
              <strong>{payee.name}</strong>
              <div className="number">{payee.number}</div>
              <span className="via">via {payee.method}</span>
              <div>
                <button type="button" className="mm-pl-btn mm-pl-btn--ghost" onClick={copy}>
                  <Copy size={15} /> {copied ? "Number copied" : "Copy number"}
                </button>
              </div>
            </>
          ) : (
            <p style={{ marginTop: 6, color: "var(--pl-muted)" }}>Payments are being set up. Please check back shortly.</p>
          )}
        </section>

        <section className="mm-pl-section" data-tour="howto">
          <h3>How to pay</h3>
          <ol className="mm-pl-checks">
            <li><span>1</span><span>Open {payee?.method || "mobile money"} on the phone you'll pay from.</span></li>
            <li><span>2</span><span>Choose Send Money and enter the number above.</span></li>
            <li><span>3</span><span>Check the name on the screen says <strong>{payee?.name || "the name above"}</strong>. If it doesn't, stop and don't pay.</span></li>
            <li><span>4</span><span>Enter exactly <strong>{quote != null ? formatUgxCode(quote) : formatUSD(amount)}</strong> ({formatUSD(amount)} at today's rate) and confirm with your PIN.</span></li>
            <li><span>5</span><span>Keep the confirmation SMS. It has the transaction ID.</span></li>
          </ol>
          <p className="mm-pl-warn">MAK MART will never ask for your PIN.</p>
          <p className="mm-pl-fxnote">
            Plans are priced in US dollars and you pay in shillings. The amount follows the exchange rate
            ({source === "live" ? "live rate" : "estimated rate, the live one could not be reached"}). The amount shown when you send the request is the one we check against.{" "}
            <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer">Rates by Exchange Rate API</a>
          </p>
        </section>

        <section className="mm-pl-section" data-tour="proof">
          <h3>After you've paid</h3>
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
        </section>

        <section className="mm-pl-section" data-tour="send">
          <label className="mm-pl-confirm">
            <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
            <span>I checked that the name matched before I paid.</span>
          </label>
          <button
            type="button"
            className="mm-pl-btn mm-pl-btn--block"
            onClick={submit}
            disabled={submitting || !confirmed || !payeeReady}
          >
            {submitting ? "Sending…" : "Send payment request"}
          </button>
        </section>
      </div>

      {formError && <div className="mm-pl-error" role="alert">{formError}</div>}

      <div className="mm-pl-next">
        <strong>What happens next:</strong> we check our statement and activate your plan, usually within a few hours.
      </div>
      <div className="mm-pl-footer">
        <button type="button" className="mm-pl-btn mm-pl-btn--ghost" onClick={onBack} disabled={submitting}>
          Back to plans
        </button>
      </div>

      {tourOpen && <SpotlightTour steps={tourSteps} onClose={closeTour} />}
    </div>
  );
}

export default PlanCheckout;
