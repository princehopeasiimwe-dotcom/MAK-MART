import "../../styles/plans.css";

// Shown next to a name when the account has an active Pro plan.
// It shows a plan, not a verification: verification is still an admin approval.
function ProBadge({ show = false }) {
  if (!show) return null;
  return (
    <span className="mm-pl-badge" title="MAK MART Pro member" aria-label="Pro member">
      Pro
    </span>
  );
}

export default ProBadge;
