import { supabase } from "../lib/supabase";

const WORKER_URL = (import.meta.env.VITE_AI_WORKER_URL || "").replace(/\/$/, "");

// The assistant only appears once the Worker address is configured, so the app
// works exactly as before until it is deployed.
export const aiEnabled = Boolean(WORKER_URL);

const AiService = {
  async ask(messages) {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) throw new Error("Please sign in to use the assistant.");

    let response;
    try {
      response = await fetch(`${WORKER_URL}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ messages }),
      });
    } catch {
      throw new Error("Couldn't reach the assistant. Check your connection and try again.");
    }

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(payload.error || "The assistant is unavailable right now.");
      error.reason = payload.reason;
      throw error;
    }
    return payload; // { reply, remaining, limit }
  },

  async getSummary() {
    const { data, error } = await supabase.rpc("ai_admin_summary");
    if (error) throw error;
    return data;
  },
};

export default AiService;
