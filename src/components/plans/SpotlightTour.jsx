import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "../../styles/plans.css";

const PAD = 8;     // breathing room around the lit feature
const RADIUS = 16;
const BAR = 110;   // space kept free for the Skip / Next buttons

// A quick run-through: the whole screen is dimmed and blurred except one
// feature, which stays bright with a short explanation. Targets are marked in
// the page with data-tour="name".
function SpotlightTour({ steps, onClose }) {
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState(null);
  const [view, setView] = useState({ w: window.innerWidth, h: window.innerHeight });
  const nextRef = useRef(null);

  const step = steps[index];
  const last = index === steps.length - 1;

  const measure = useCallback(() => {
    setView({ w: window.innerWidth, h: window.innerHeight });
    const el = document.querySelector(`[data-tour="${step.target}"]`);
    if (!el) {
      setBox(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    setBox({ x: rect.left - PAD, y: rect.top - PAD, w: rect.width + PAD * 2, h: rect.height + PAD * 2 });
  }, [step.target]);

  useLayoutEffect(() => {
    document.querySelector(`[data-tour="${step.target}"]`)?.scrollIntoView({ block: "center", behavior: "auto" });
    // eslint-disable-next-line react-hooks/set-state-in-effect
    measure();
    const settle = setTimeout(measure, 150); // after the scroll has finished
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      clearTimeout(settle);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [measure, step.target]);

  const next = useCallback(() => {
    if (last) onClose();
    else setIndex((current) => current + 1);
  }, [last, onClose]);

  useEffect(() => {
    nextRef.current?.focus();
  }, [index]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight" || event.key === "Enter") next();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, onClose]);

  // The dim layer has a rounded hole where the lit feature is
  let hole = "";
  if (box) {
    const { x, y, w, h } = box;
    const r = RADIUS;
    hole =
      `M0 0H${view.w}V${view.h}H0Z ` +
      `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}` +
      `A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}` +
      `V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
  }

  // Put the words on whichever side of the lit feature has more room
  let tipStyle = { top: "50%", transform: "translateY(-50%)" };
  if (box) {
    const below = view.h - BAR - (box.y + box.h);
    const above = box.y;
    tipStyle = below >= above
      ? { top: Math.min(box.y + box.h + 18, view.h - BAR - 140) }
      : { bottom: view.h - box.y + 18 };
  }

  return createPortal(
    <div className="mm-pl-tour" role="dialog" aria-modal="true" aria-label="Payment walkthrough">
      <div
        className="mm-pl-tour__shade"
        style={hole ? { clipPath: `path(evenodd, '${hole}')`, WebkitClipPath: `path(evenodd, '${hole}')` } : undefined}
      />
      {box && <div className="mm-pl-tour__ring" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />}

      <div className="mm-pl-tour__tip" style={tipStyle} aria-live="polite">
        <h3>{step.title}</h3>
        <p>{step.text}</p>
        <div className="mm-pl-tour__dots" aria-hidden="true">
          {steps.map((item, i) => (
            <i key={item.target} className={i === index ? "on" : ""} />
          ))}
        </div>
      </div>

      <div className="mm-pl-tour__bar">
        <button type="button" className="mm-pl-tour__skip" onClick={onClose}>Skip</button>
        <button type="button" className="mm-pl-tour__next" onClick={next} ref={nextRef}>
          {last ? "Got it" : "Next"}
        </button>
      </div>
    </div>,
    document.body
  );
}

export default SpotlightTour;
