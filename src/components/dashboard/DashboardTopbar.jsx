import { Search, Sparkles, Store } from "lucide-react";
import "../../styles/dashnav.css";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || "");

// Top of the dashboard. Phone: your store name, search, plan and alerts.
// Desktop: the jump bar, Ask AI and alerts (the plan lives in the left menu).
function DashboardTopbar({ brandName, roleLabel, aiOn, onOpenPalette, BrandIcon = Store, placeholder = "Jump to anything: orders, products, insights…", children }) {
  return (
    <header className="dn-topbar">
      <div className="dn-topbar__brand">
        <span className="dn-logo"><BrandIcon size={18} /></span>
        <div>
          <b>{brandName}</b>
          <small>{roleLabel}</small>
        </div>
      </div>

      <button type="button" className="dn-jump" onClick={onOpenPalette} aria-label="Jump to a page or action">
        <Search size={18} aria-hidden="true" />
        <span>{placeholder}</span>
        <kbd>{isMac ? "⌘ K" : "Ctrl K"}</kbd>
      </button>

      <div className="dn-topbar__right">
        {aiOn && (
          <button
            type="button"
            className="dn-ask"
            onClick={() => window.dispatchEvent(new Event("mm-open-assistant"))}
            aria-label="Ask the MAK MART assistant"
          >
            <Sparkles size={16} />
            <span>Ask AI</span>
          </button>
        )}
        {children}
      </div>
    </header>
  );
}

export default DashboardTopbar;
