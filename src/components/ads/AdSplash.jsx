import { useState } from "react";
import { Link } from "react-router-dom";
import { AD_SPLASH } from "../../config/adSplash";
import "../../styles/adsplash.css";

const KEY = `mm_ad_seen_${AD_SPLASH.version}`;

function alreadySeen() {
  try {
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

function markSeen() {
  try {
    sessionStorage.setItem(KEY, "1");
  } catch {
    /* private mode: it simply shows again next visit */
  }
}

// A slim banner at the top of the page. It never covers the screen and
// never blocks scrolling, so people can start shopping straight away.
export default function AdSplash() {
  const [open, setOpen] = useState(
    () =>
      AD_SPLASH.enabled &&
      !alreadySeen() &&
      !AD_SPLASH.skipPrefixes.some((p) => window.location.pathname.startsWith(p)),
  );

  if (!open) return null;

  const close = () => {
    markSeen();
    setOpen(false);
  };

  return (
    <div className="mm-welcome" role="region" aria-label="Announcement">
      <p className="mm-welcome__text">
        <strong>{AD_SPLASH.title}</strong>
        <span>{AD_SPLASH.text}</span>
      </p>
      <Link to={AD_SPLASH.to} className="mm-welcome__join" onClick={close}>
        {AD_SPLASH.button}
      </Link>
      <button type="button" className="mm-welcome__close" onClick={close} aria-label="Close banner">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  );
}