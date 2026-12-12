/* global process */
// Vercel serverless function: /api/university-email/send
// Emails a 6-digit code to a Makerere webmail address so a vendor or service
// provider can prove the mailbox is theirs.
//
// The code is made HERE; the database only ever gets a one-way hash of it.
//
// Vercel environment variables needed (NONE of them start with VITE_):
//   SUPABASE_SERVICE_ROLE_KEY   Supabase > Project Settings > API > service_role (secret!)
//   RESEND_API_KEY              from resend.com
//   MAIL_FROM                   optional, e.g.  Mak Mart <no-reply@makmart.online>
// It also reads VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, which you already have.

import { createHash, randomInt } from "node:crypto";

const UNIVERSITY_EMAIL = /^[a-z0-9._%+-]+@([a-z0-9-]+\.)*mak\.ac\.ug$/;

function supabaseUrl() {
  return process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
}

// Who is calling? Ask Supabase to check the sign-in token.
async function getUser(req) {
  const header = req.headers?.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const url = supabaseUrl();
  const anon = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!token || !url || !anon) return null;

  try {
    const response = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: anon, Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return null;
    const user = await response.json();
    return user?.id ? user : null;
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const user = await getUser(req);
  if (!user) return res.status(401).json({ error: "Please sign in first." });

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const resendKey = process.env.RESEND_API_KEY;
  if (!serviceKey || !resendKey) {
    return res.status(503).json({ error: "Email verification is not switched on yet. Please contact the site admin." });
  }

  const email = String(req.body?.email || "").trim().toLowerCase();
  const regNumber = String(req.body?.regNumber || "").trim().slice(0, 30);

  if (!UNIVERSITY_EMAIL.test(email) || email.length > 120) {
    return res.status(400).json({ error: "Please use your Makerere webmail address (for example name@students.mak.ac.ug)." });
  }

  const code = String(randomInt(0, 1000000)).padStart(6, "0");
  const hash = createHash("sha256").update(`${user.id}:${email}:${code}`).digest("hex");

  // Save the hash. The database also enforces the limits (one code per 30 seconds, 5 an hour).
  const saved = await fetch(`${supabaseUrl()}/rest/v1/rpc/store_university_code`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ p_user: user.id, p_email: email, p_reg: regNumber || null, p_hash: hash }),
  }).catch(() => null);

  if (!saved) return res.status(502).json({ error: "Could not reach the database. Please try again." });

  if (!saved.ok) {
    if (saved.status === 404) {
      return res.status(503).json({ error: "Email verification is not switched on yet. The site admin needs to run the latest database update." });
    }
    const detail = await saved.json().catch(() => ({}));
    // our own friendly messages come through as P0001
    if (detail?.code === "P0001" && detail?.message) {
      return res.status(400).json({ error: detail.message });
    }
    return res.status(500).json({ error: "Could not create a code. Please try again." });
  }

  const from = process.env.MAIL_FROM || "Mak Mart <no-reply@makmart.online>";
  const sent = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [email],
      subject: `${code} is your Mak Mart verification code`,
      text: `Your Mak Mart verification code is ${code}.\n\nIt works for 10 minutes. If you did not ask for it, ignore this email.`,
      html: `<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto;padding:24px">
        <h2 style="margin:0 0 12px">Mak Mart</h2>
        <p>Use this code to verify your university email:</p>
        <p style="font-size:34px;letter-spacing:8px;font-weight:700;margin:16px 0">${code}</p>
        <p style="color:#555">It works for 10 minutes. If you did not ask for it, you can ignore this email.</p>
      </div>`,
    }),
  }).catch(() => null);

  if (!sent || !sent.ok) {
    return res.status(502).json({ error: "We could not send the email. Please try again in a minute." });
  }

  return res.status(200).json({ ok: true });
}