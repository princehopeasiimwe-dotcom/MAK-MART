import useExchangeRate from "../../services/fxService";
import { formatUgxCode, formatUSD, usdToUgx } from "../../utils/currency";

// A price in US dollars with the Ugandan shilling amount underneath in small
// type. The shilling figure follows the live rate; if the rate service can't be
// reached it shows an estimate marked "approx.".
export default function PriceTag({ usd, per, align = "left", className = "" }) {
  const { rate, source, updatedAt } = useExchangeRate();
  const ugx = usdToUgx(usd, rate);
  const live = source === "live";
  const when = updatedAt
    ? new Date(updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : null;
  const title = rate
    ? `1 USD = ${Math.round(rate).toLocaleString("en-UG")} UGX (${live ? `live, checked ${when}` : source === "cached" ? `saved rate from ${when}` : "estimate, live rate unavailable"})`
    : undefined;

  return (
    <span className={`mm-price ${className}`} style={{ textAlign: align }} data-testid="price-tag">
      <span className="mm-price__usd">
        {formatUSD(usd)}
        {per && <small>/{per}</small>}
      </span>
      {ugx != null && (
        <span className="mm-price__ugx" title={title}>
          ≈ {formatUgxCode(ugx)}
          {!live && <i> approx.</i>}
        </span>
      )}
    </span>
  );
}
