import { formatDate } from "../../utils/formatters";

// Shown at the top of the dashboard. Tapping it opens the plan menu.
function PlanStatusChip({ status, planName, onOpen }) {
  let label = "Free plan";
  let tone = "";
  if (status?.subscription) {
    label = `${planName || "Paid"} plan · until ${formatDate(status.subscription.period_end)}`;
    tone = " is-active";
  } else if (status?.pending) {
    label = "Payment awaiting approval";
    tone = " is-pending";
  }

  return (
    <button type="button" className={`mm-pl-chip${tone}`} onClick={onOpen} aria-label={`Your plan: ${label}. Tap to change`}>
      <span className="mm-pl-chip__dot" aria-hidden="true" />
      {label}
      <span className="mm-pl-chip__more">Change</span>
    </button>
  );
}

export default PlanStatusChip;
