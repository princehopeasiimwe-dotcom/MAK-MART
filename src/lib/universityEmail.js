import { supabase } from "./supabase";

// Anything @mak.ac.ug (students.mak.ac.ug, staff, and the older college addresses).
// The database and the server repeat this check; this one just gives quick feedback.
const UNIVERSITY_EMAIL = /^[a-z0-9._%+-]+@([a-z0-9-]+\.)*mak\.ac\.ug$/;

export const isUniversityEmail = (value) =>
  UNIVERSITY_EMAIL.test(String(value || "").trim().toLowerCase());

export const isRegNumber = (value) => /^[A-Za-z0-9/-]{4,30}$/.test(String(value || "").trim());

// The verified university email for one account, or null.
export async function getVerification(userId) {
  const { data, error } = await supabase
    .from("seller_verifications")
    .select("university_email, reg_number, verified_at")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

// Asks the server to email a 6-digit code to the webmail address.
export async function sendUniversityCode({ email, regNumber }) {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error("Please sign in first.");

  const response = await fetch("/api/university-email/send", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ email, regNumber }),
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Could not send the code. Please try again.");
}

// Checks the code the seller typed in. Resolves to { ok, message }.
export async function verifyUniversityCode(code) {
  const { data, error } = await supabase.rpc("verify_university_email", { p_code: code });
  if (error) throw error;
  return data || { ok: false, message: "Could not check the code." };
}

// For the admin screens: owner id -> verification row.
export async function getVerificationsFor(ownerIds) {
  const ids = [...new Set((ownerIds || []).filter(Boolean))];
  if (ids.length === 0) return {};

  const { data, error } = await supabase
    .from("seller_verifications")
    .select("user_id, university_email, reg_number")
    .in("user_id", ids);

  // null = migration 037 has not been run yet, so approvals are not held back
  if (error) return null;
  return Object.fromEntries((data || []).map((row) => [row.user_id, row]));
}