// Helpers shared by the plans, checkout and admin screens.

export function periodLabel(period) {
  return period === "semester" ? "per semester" : "per month";
}

export function periodMonths(period, semesterMonths = 4) {
  return period === "semester" ? semesterMonths : 1;
}

// How much a semester saves compared with paying monthly for the same months.
export function semesterSavingPercent(plan, semesterMonths = 4) {
  const monthlyTotal = (plan?.monthly_price || 0) * semesterMonths;
  if (!plan?.semester_price || monthlyTotal <= 0) return 0;
  return Math.max(0, Math.round((1 - plan.semester_price / monthlyTotal) * 100));
}

// Accepts 0712345678, +256712345678, 256 712 345 678 and returns a clean value
export function cleanPhone(value = "") {
  return value.replace(/[\s-]/g, "");
}

export function cleanTransactionRef(value = "") {
  return value.trim().toUpperCase();
}

export const PAYMENT_STATUS_LABEL = {
  pending: "Waiting for approval",
  approved: "Approved",
  rejected: "Not approved",
  cancelled: "Cancelled",
};
