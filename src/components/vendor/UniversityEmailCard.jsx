import { useEffect, useState } from "react";
import { MailCheck } from "lucide-react";

import useAuth from "../../hooks/useAuth";
import {
  getVerification,
  isRegNumber,
  isUniversityEmail,
  sendUniversityCode,
  verifyUniversityCode,
} from "../../lib/universityEmail";

// Shown to vendors and service providers until they have proved their Makerere
// webmail address with a 6-digit code. Customers and admins never see it.
function UniversityEmailCard() {
  const { user, vendor, serviceProvider, isAdmin } = useAuth();
  const userId = user?.id;
  const isSeller = Boolean(vendor || serviceProvider);

  const [state, setState] = useState("loading"); // loading | needed | verified | unavailable
  const [step, setStep] = useState("email"); // email | code
  // A seller who signed up with their webmail only needs to type the code.
  const [email, setEmail] = useState(() => (isUniversityEmail(user?.email) ? user.email : ""));
  const [regNumber, setRegNumber] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (!userId || !isSeller || isAdmin) return undefined;
    let active = true;

    getVerification(userId)
      .then((row) => {
        if (active) setState(row ? "verified" : "needed");
      })
      .catch(() => {
        // the database update (037) is not installed yet: stay out of the way
        if (active) setState("unavailable");
      });

    return () => {
      active = false;
    };
  }, [userId, isSeller, isAdmin]);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const timer = setTimeout(() => setWait((n) => n - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  if (!userId || !isSeller || isAdmin || state !== "needed") return null;

  const sendCode = async (event) => {
    event?.preventDefault?.();
    setError("");

    if (!isUniversityEmail(email)) {
      setError("Please use your Makerere webmail, for example name@students.mak.ac.ug.");
      return;
    }
    if (regNumber && !isRegNumber(regNumber)) {
      setError("That registration number does not look right.");
      return;
    }

    setBusy(true);
    try {
      await sendUniversityCode({ email: email.trim(), regNumber: regNumber.trim() });
      setStep("code");
      setCode("");
      setWait(30);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const checkCode = async (event) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result = await verifyUniversityCode(code);
      if (result.ok) {
        setState("verified");
      } else {
        setError(result.message);
      }
    } catch (err) {
      setError(err.message || "Could not check the code. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="insights-card university-card">
      <h2><MailCheck size={20} /> Verify your university email</h2>
      <p>
        Vendors and service providers on Mak Mart use their Makerere webmail. Verify yours so an admin can
        approve your account. Your normal login email stays the same.
      </p>

      {error && <div className="form-error" role="alert">{error}</div>}

      {step === "email" ? (
        <form onSubmit={sendCode}>
          <div className="form-group">
            <label htmlFor="uni-email">University email</label>
            <input
              id="uni-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="name@students.mak.ac.ug"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="uni-reg">Registration number (optional)</label>
            <input
              id="uni-reg"
              placeholder="e.g. 2300712345"
              maxLength={30}
              value={regNumber}
              onChange={(event) => setRegNumber(event.target.value)}
            />
          </div>

          <button type="submit" className="primary-button" disabled={busy}>
            {busy ? "Sending..." : "Send me a code"}
          </button>
        </form>
      ) : (
        <form onSubmit={checkCode}>
          <p className="field-hint">We sent a 6-digit code to <strong>{email.trim()}</strong>. It works for 10 minutes. Check your spam folder too.</p>

          <div className="form-group">
            <label htmlFor="uni-code">6-digit code</label>
            <input
              id="uni-code"
              className="university-card__code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
              required
            />
          </div>

          <div className="university-card__actions">
            <button type="submit" className="primary-button" disabled={busy || code.length !== 6}>
              {busy ? "Checking..." : "Verify"}
            </button>
            <button type="button" className="secondary-button" disabled={busy || wait > 0} onClick={sendCode}>
              {wait > 0 ? `Send again in ${wait}s` : "Send again"}
            </button>
            <button type="button" className="secondary-button" onClick={() => { setStep("email"); setError(""); }}>
              Change email
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export default UniversityEmailCard;