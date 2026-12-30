import { useEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

// Scroll memory for the whole app.
//   - Opening a new page (link tap) starts at the top.
//   - Going BACK or FORWARD returns to exactly where the person was.
// The browser's own memory is switched off because pages here load their
// content after the first paint, so it often restores too early and lands on 0.

const STORE = "mm-scroll-v1";
const MAX_SAVED = 80;

const positions = (() => {
  try {
    return JSON.parse(sessionStorage.getItem(STORE) || "{}");
  } catch {
    return {};
  }
})();

function flush() {
  try {
    const keys = Object.keys(positions);
    if (keys.length > MAX_SAVED) {
      keys.slice(0, keys.length - MAX_SAVED).forEach((k) => delete positions[k]);
    }
    sessionStorage.setItem(STORE, JSON.stringify(positions));
  } catch {
    // private mode or storage full: the app still works, it just forgets on refresh
  }
}

const jump = (top) => window.scrollTo({ top, left: 0, behavior: "instant" });

function ScrollManager() {
  const location = useLocation();
  const navType = useNavigationType();

  const keyRef = useRef(location.key);
  const pathRef = useRef(location.pathname);
  const stopRestore = useRef(() => {});

  // Remember where this page is scrolled to.
  useEffect(() => {
    let previous;
    try {
      previous = window.history.scrollRestoration;
      window.history.scrollRestoration = "manual";
    } catch {
      // very old browsers: nothing to switch off
    }

    let frame = 0;
    const save = () => {
      positions[keyRef.current] = Math.round(window.scrollY);
    };
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        save();
      });
    };
    const onLeaving = () => {
      save();
      flush();
    };
    const onHidden = () => {
      if (document.visibilityState === "hidden") onLeaving();
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    // Saved just before a tap or the back button changes the page.
    window.addEventListener("pointerdown", save, { capture: true, passive: true });
    window.addEventListener("popstate", save);
    window.addEventListener("pagehide", onLeaving);
    document.addEventListener("visibilitychange", onHidden);

    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointerdown", save, { capture: true });
      window.removeEventListener("popstate", save);
      window.removeEventListener("pagehide", onLeaving);
      document.removeEventListener("visibilitychange", onHidden);
      if (frame) cancelAnimationFrame(frame);
      try {
        if (previous) window.history.scrollRestoration = previous;
      } catch {
        // ignore
      }
    };
  }, []);

  // React to each page change.
  useEffect(() => {
    stopRestore.current();

    const previousPath = pathRef.current;
    keyRef.current = location.key;
    pathRef.current = location.pathname;

    if (navType === "POP") {
      const target = positions[location.key] || 0;
      if (target === 0) {
        jump(0);
        return undefined;
      }

      // The page may still be arriving (code or data), so keep nudging for up
      // to 2 seconds, and give up the moment the person scrolls themselves.
      let id = 0;
      const started = performance.now();
      const end = () => {
        cancelAnimationFrame(id);
        window.removeEventListener("touchstart", end);
        window.removeEventListener("wheel", end);
        window.removeEventListener("keydown", end);
        stopRestore.current = () => {};
      };
      const step = () => {
        const room = document.documentElement.scrollHeight - window.innerHeight;
        jump(Math.min(target, Math.max(0, room)));
        if (Math.abs(window.scrollY - target) <= 2 || performance.now() - started > 2000) {
          end();
          return;
        }
        id = requestAnimationFrame(step);
      };
      window.addEventListener("touchstart", end, { passive: true });
      window.addEventListener("wheel", end, { passive: true });
      window.addEventListener("keydown", end);
      stopRestore.current = end;
      step();
      return end;
    }

    // A new page (link tap or redirect): start at the top. Changing only the
    // filters or search in the address (same page) leaves the scroll alone.
    if (previousPath !== location.pathname) jump(0);
    return undefined;
  }, [location.key, location.pathname, navType]);

  return null;
}

export default ScrollManager;