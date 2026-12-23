import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { Send, Sparkles, X } from "lucide-react";

import useAuth from "../../hooks/useAuth";
import AiService, { aiEnabled } from "../../services/aiService";
import "../../styles/assistant.css";

const SUGGESTIONS = [
  "How do I become a vendor?",
  "What does the Pro plan include?",
  "How do I pay for a plan?",
];

const GREETING = "Hi! I can answer questions about MAK MART: buying, selling, plans and payments. What would you like to know?";

// Floating help assistant for signed-in people. Answers come from the Worker,
// which uses the admin-edited help text and the live plan details.
function AssistantBubble() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [remaining, setRemaining] = useState(null);
  const endRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, busy, open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // The dashboard menu has its own "Ask AI" buttons that open this panel
  useEffect(() => {
    const openFromMenu = () => setOpen(true);
    window.addEventListener("mm-open-assistant", openFromMenu);
    return () => window.removeEventListener("mm-open-assistant", openFromMenu);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!aiEnabled || !user || pathname.startsWith("/admin")) return null;

  // Seller dashboards open the assistant from their own menu instead
  const inDashboard = /^\/(vendor|provider)\//.test(pathname);

  const send = async (question) => {
    const content = (question ?? text).trim();
    if (!content || busy) return;

    const next = [...messages, { role: "user", content }];
    setMessages(next);
    setText("");
    setError("");
    setBusy(true);
    try {
      const result = await AiService.ask(next);
      setMessages([...next, { role: "assistant", content: result.reply }]);
      setRemaining(result.remaining);
    } catch (err) {
      setError(err.message);
      if (err.reason === "limit") setRemaining(0);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {!open && !inDashboard && (
        <button type="button" className="mm-ai-fab" onClick={() => setOpen(true)} aria-label="Ask the MAK MART assistant">
          <Sparkles size={22} />
          <span>Ask</span>
        </button>
      )}

      {open && (
        <section className={`mm-ai-panel ${inDashboard ? "mm-ai-panel--dash" : ""}`} role="dialog" aria-label="MAK MART assistant">
          <header className="mm-ai-head">
            <div>
              <strong>MAK MART Assistant</strong>
              <small>{remaining == null ? "Ask about buying, selling and plans" : `${remaining} ${remaining === 1 ? "question" : "questions"} left today`}</small>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close assistant"><X size={18} /></button>
          </header>

          <div className="mm-ai-body" aria-live="polite">
            <div className="mm-ai-msg is-bot">{GREETING}</div>
            {messages.map((m, i) => (
              <div key={i} className={`mm-ai-msg ${m.role === "user" ? "is-me" : "is-bot"}`}>{m.content}</div>
            ))}
            {busy && <div className="mm-ai-msg is-bot mm-ai-typing" aria-label="Thinking"><i /><i /><i /></div>}
            {messages.length === 0 && !busy && (
              <div className="mm-ai-chips">
                {SUGGESTIONS.map((item) => (
                  <button key={item} type="button" onClick={() => send(item)}>{item}</button>
                ))}
              </div>
            )}
            {error && <div className="mm-ai-error" role="alert">{error}</div>}
            <div ref={endRef} />
          </div>

          <form className="mm-ai-form" onSubmit={(event) => { event.preventDefault(); send(); }}>
            <input
              ref={inputRef}
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Type your question"
              maxLength={500}
              aria-label="Your question"
            />
            <button type="submit" disabled={busy || !text.trim()} aria-label="Send"><Send size={18} /></button>
          </form>
          <p className="mm-ai-note">AI can make mistakes. For payments, follow the steps on the payment screen.</p>
        </section>
      )}
    </>
  );
}

export default AssistantBubble;
