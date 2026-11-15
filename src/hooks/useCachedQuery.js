import { useCallback, useEffect, useRef, useState } from "react";
import { fetchCached, peekEntry, setCached } from "../lib/queryCache";

const STALE_AFTER = 30_000; // refresh quietly when the tab comes back after 30s

// Shows cached data immediately (no spinner) and refreshes it in the background.
// `loading` is only true when there is nothing to show yet.
export default function useCachedQuery(key, fetcher, { enabled = true, initial = [] } = {}) {
  const fetcherRef = useRef(fetcher);
  const keyRef = useRef(key);
  const aliveRef = useRef(true);

  // keep the latest fetcher/key available to async callbacks
  useEffect(() => {
    fetcherRef.current = fetcher;
    keyRef.current = key;
  });

  const [state, setState] = useState(() => {
    const cached = peekEntry(key);
    return { key, data: cached ? cached.data : initial, loading: enabled && !cached, error: null };
  });

  // Derived during render so a changed key never flashes the previous key's data.
  const cachedNow = peekEntry(key);
  const sameKey = state.key === key;
  const data = sameKey ? state.data : cachedNow ? cachedNow.data : initial;
  const loading = sameKey ? state.loading : enabled && !cachedNow;
  const error = sameKey ? state.error : null;

  const run = useCallback(
    async ({ force = false } = {}) => {
      const runKey = key;
      const hadData = Boolean(peekEntry(runKey));
      if (!hadData) {
        setState((s) => ({ key: runKey, data: s.key === runKey ? s.data : initial, loading: true, error: null }));
      }

      const attempt = () => fetchCached(runKey, () => fetcherRef.current(), { force });
      try {
        let result;
        try {
          result = await attempt();
        } catch {
          // one quiet retry, which fixes most "had to refresh the page" moments
          await new Promise((resolve) => setTimeout(resolve, 1200));
          result = await fetchCached(runKey, () => fetcherRef.current(), { force: true });
        }
        if (aliveRef.current && keyRef.current === runKey) {
          setState({ key: runKey, data: result ?? initial, loading: false, error: null });
        }
        return result;
      } catch (err) {
        const message = err?.message || "Something went wrong.";
        if (aliveRef.current && keyRef.current === runKey) {
          // keep whatever is already on screen instead of blanking it
          setState((s) => ({
            key: runKey,
            data: peekEntry(runKey)?.data ?? (s.key === runKey ? s.data : initial),
            loading: false,
            error: peekEntry(runKey) ? null : message,
          }));
        }
        return peekEntry(runKey)?.data ?? initial;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key]
  );

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (enabled) run();
  }, [enabled, run]);

  // Quietly refresh when the person returns to the tab or the phone is back online.
  useEffect(() => {
    if (!enabled) return undefined;
    const refreshIfOld = () => {
      if (document.visibilityState === "hidden") return;
      const entry = peekEntry(keyRef.current);
      if (!entry || Date.now() - entry.time > STALE_AFTER) run({ force: true });
    };
    document.addEventListener("visibilitychange", refreshIfOld);
    window.addEventListener("online", refreshIfOld);
    return () => {
      document.removeEventListener("visibilitychange", refreshIfOld);
      window.removeEventListener("online", refreshIfOld);
    };
  }, [enabled, run]);

  // Change the list locally (and in the cache) without waiting for the server.
  const mutate = useCallback(
    (updater) => {
      const current = peekEntry(key)?.data ?? data;
      const next = typeof updater === "function" ? updater(current) : updater;
      setCached(key, next);
      setState({ key, data: next, loading: false, error: null });
    },
    [key, data]
  );

  return { data, loading, error, refresh: run, mutate };
}
