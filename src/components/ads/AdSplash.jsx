import { useCallback, useEffect, useRef, useState } from "react";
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

export default function AdSplash() {
  // Decided once, at the very first render, so the ad covers the app from the first paint.
  const [open, setOpen] = useState(
    () =>
      AD_SPLASH.enabled &&
      !alreadySeen() &&
      !AD_SPLASH.skipPrefixes.some((p) => window.location.pathname.startsWith(p)),
  );
  const [loaded, setLoaded] = useState(false);
  const closeRef = useRef(null);

  const close = useCallback(() => {
    markSeen();
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  if (!open) return null;

  return (
    <div
      className="adsplash"
      role="dialog"
      aria-modal="true"
      aria-label="Announcement"
      onClick={close}
    >
      <div className="adsplash__bg" style={{ backgroundImage: `url(${AD_SPLASH.image})` }} aria-hidden="true" />
      <button
        ref={closeRef}
        type="button"
        className="adsplash__close"
        onClick={close}
        aria-label="Close ad and continue to MAK MART"
      >
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
      <figure className="adsplash__frame" onClick={(e) => e.stopPropagation()}>
        <img
          className={`adsplash__img ${loaded ? "is-loaded" : ""}`}
          src={AD_SPLASH.image}
          alt={AD_SPLASH.alt}
          fetchPriority="high"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={close}
          draggable="false"
        />
        {!loaded && <span className="adsplash__spin" aria-hidden="true" />}
      </figure>
      <button type="button" className="adsplash__skip" onClick={close}>
        Continue to MAK MART
      </button>
    </div>
  );
}
