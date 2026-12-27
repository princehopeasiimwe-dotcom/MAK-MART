export function formatCurrency(
  amount = 0,
  currency = "UGX"
) {
  return new Intl.NumberFormat(
    "en-UG",
    {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }
  ).format(Number(amount) || 0);
}

export function formatUGX(amount = 0) {
  return formatCurrency(amount, "UGX");
}

// Plan prices are in US dollars. Whole dollars show without cents ($8),
// anything else shows two decimals ($6.50).
export function formatUSD(amount = 0) {
  const value = Number(amount) || 0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
}

// "UGX 30,000" (the short "USh" symbol is not what people here write)
export function formatUgxCode(amount = 0) {
  return `UGX ${Math.round(Number(amount) || 0).toLocaleString("en-US")}`;
}

// Dollars -> shillings at a given rate, rounded to the nearest 100 so the
// number is easy to type into mobile money. The server uses the same rule.
export function usdToUgx(usd, rate) {
  const value = Number(usd);
  const r = Number(rate);
  if (!Number.isFinite(value) || !Number.isFinite(r) || r <= 0) return null;
  return Math.round((value * r) / 100) * 100;
}
