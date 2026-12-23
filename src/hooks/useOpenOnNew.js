import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";

// The Create menu sends people to a page with ?new=1. This opens that page's
// "add" window once, then removes the ?new=1 so a refresh does not reopen it.
export default function useOpenOnNew(open, enabled = true) {
  const [params, setParams] = useSearchParams();
  const openRef = useRef(open);

  useEffect(() => {
    openRef.current = open;
  });

  const wanted = params.get("new") === "1";

  useEffect(() => {
    if (!wanted || !enabled) return;
    openRef.current();
    const next = new URLSearchParams(params);
    next.delete("new");
    setParams(next, { replace: true });
  }, [wanted, enabled, params, setParams]);
}
