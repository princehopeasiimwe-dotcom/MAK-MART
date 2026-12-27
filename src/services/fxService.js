import { useSyncExternalStore } from "react";
import { supabase } from "../lib/supabase";

// Live US dollar -> Ugandan shilling rate, fetched in the browser while online.
// Source: open.er-api.com (free, no key; the rate is refreshed about once a day).
// If it can't be reached, the admin's fallback rate (platform_settings) is used and
// shown as an estimate. Nothing here is a secret.
const SOURCE_URL = "https://open.er-api.com/v6/latest/USD";
const STORE_KEY = "mm_fx_usd_ugx_v1";
const REFRESH_MS = 60 * 60 * 1000; // look again after an hour
const TIMEOUT_MS = 6000;
const DEFAULT_LIMITS = { fallback: 4300, min: 3000, max: 6500 };

let limits = { ...DEFAULT_LIMITS };
let state = { rate: null, source: "fallback", updatedAt: null, loading: false };
let started = false;
let inFlight = null;
const listeners = new Set();

function emit(next) {
  state = { ...state, ...next };
  listeners.forEach((fn) => fn());
}

const inRange = (n) => Number.isFinite(n) && n >= limits.min && n <= limits.max;

function readStored() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (raw && Number.isFinite(raw.rate) && Number.isFinite(raw.at)) return raw;
  } catch {
    /* a missing or broken saved rate is fine */
  }
  return null;
}

function writeStored(rate, at) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ rate, at }));
  } catch {
    /* private mode: the rate is simply fetched again next time */
  }
}

// The admin's numbers (fallback and safe range). Falls back to built-in defaults.
async function loadLimits() {
  try {
    const { data, error } = await supabase
      .from("platform_settings")
      .select("key, value")
      .in("key", ["fx_fallback_ugx_per_usd", "fx_min_ugx_per_usd", "fx_max_ugx_per_usd"]);
    if (error || !data) return;
    const map = Object.fromEntries(data.map((row) => [row.key, Number(row.value)]));
    const next = {
      fallback: map.fx_fallback_ugx_per_usd > 0 ? map.fx_fallback_ugx_per_usd : DEFAULT_LIMITS.fallback,
      min: map.fx_min_ugx_per_usd > 0 ? map.fx_min_ugx_per_usd : DEFAULT_LIMITS.min,
      max: map.fx_max_ugx_per_usd > 0 ? map.fx_max_ugx_per_usd : DEFAULT_LIMITS.max,
    };
    if (next.min < next.max) limits = next;
  } catch {
    /* keep defaults */
  }
}

function settle() {
  const stored = readStored();
  if (stored && inRange(stored.rate)) {
    emit({ rate: stored.rate, source: "cached", updatedAt: stored.at, loading: false });
  } else {
    emit({ rate: limits.fallback, source: "fallback", updatedAt: null, loading: false });
  }
}

export async function refreshRate({ force = false } = {}) {
  if (inFlight) return inFlight;
  const stored = readStored();
  if (!force && stored && inRange(stored.rate) && Date.now() - stored.at < REFRESH_MS) {
    emit({ rate: stored.rate, source: "live", updatedAt: stored.at, loading: false });
    return null;
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    settle();
    return null;
  }

  emit({ loading: true });
  inFlight = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(SOURCE_URL, { signal: controller.signal, cache: "no-store" });
      if (!response.ok) throw new Error(`rate service ${response.status}`);
      const body = await response.json();
      const rate = Number(body?.rates?.UGX);
      if (!inRange(rate)) throw new Error("rate outside the safe range");
      const at = Date.now();
      writeStored(rate, at);
      emit({ rate, source: "live", updatedAt: at, loading: false });
    } catch {
      settle();
    } finally {
      clearTimeout(timer);
      inFlight = null;
    }
  })();
  return inFlight;
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  settle(); // show the saved or fallback rate straight away
  loadLimits().then(() => refreshRate());
  window.addEventListener("online", () => refreshRate({ force: true }));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshRate();
  });
  setInterval(() => refreshRate(), REFRESH_MS);
}

function subscribe(listener) {
  start();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getSnapshot = () => {
  if (state.rate == null) {
    const stored = readStored();
    state = stored && inRange(stored.rate)
      ? { ...state, rate: stored.rate, source: "cached", updatedAt: stored.at }
      : { ...state, rate: limits.fallback, source: "fallback", updatedAt: null };
  }
  return state;
};

// { rate, source: "live" | "cached" | "fallback", updatedAt, loading }
export default function useExchangeRate() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

// For tests
export function __resetFx() {
  limits = { ...DEFAULT_LIMITS };
  state = { rate: null, source: "fallback", updatedAt: null, loading: false };
  started = false;
  inFlight = null;
  listeners.clear();
}
