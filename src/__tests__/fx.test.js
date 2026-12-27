import { describe, it, expect, beforeEach, vi } from "vitest";
import { formatUSD, usdToUgx } from "../utils/currency";

vi.mock("../lib/supabase", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        in: async () => ({ data: [], error: null }),
      }),
    }),
  },
}));

import { refreshRate, __resetFx } from "../services/fxService";

const store = {};
beforeEach(() => {
  __resetFx();
  for (const k of Object.keys(store)) delete store[k];
  vi.stubGlobal("localStorage", {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
  });
  vi.stubGlobal("navigator", { onLine: true });
});

const mockRate = (rate, ok = true) => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok, status: ok ? 200 : 500, json: async () => ({ rates: { UGX: rate } }) })));
};

describe("dollar prices", () => {
  it("shows whole dollars without cents and others with two decimals", () => {
    expect(formatUSD(8)).toBe("$8");
    expect(formatUSD(6.5)).toBe("$6.50");
    expect(formatUSD(0)).toBe("$0");
  });
  it("converts to shillings rounded to the nearest 100", () => {
    expect(usdToUgx(3, 4289)).toBe(12900);
    expect(usdToUgx(6.5, 4300)).toBe(28000);
    expect(usdToUgx(0, 4300)).toBe(0);
  });
  it("returns null for a missing rate", () => {
    expect(usdToUgx(3, null)).toBeNull();
    expect(usdToUgx(3, 0)).toBeNull();
    expect(usdToUgx("abc", 4300)).toBeNull();
  });
});

describe("live exchange rate", () => {
  it("uses the live rate and saves it", async () => {
    mockRate(4289.9);
    await refreshRate({ force: true });
    expect(JSON.parse(store.mm_fx_usd_ugx_v1).rate).toBe(4289.9);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("ignores a rate outside the safe range", async () => {
    mockRate(12);
    await refreshRate({ force: true });
    expect(store.mm_fx_usd_ugx_v1).toBeUndefined();
  });
  it("keeps the saved rate when the service fails", async () => {
    mockRate(4300);
    await refreshRate({ force: true });
    mockRate(0, false);
    await refreshRate({ force: true });
    expect(JSON.parse(store.mm_fx_usd_ugx_v1).rate).toBe(4300);
  });
  it("does not call the service again within the hour", async () => {
    mockRate(4300);
    await refreshRate({ force: true });
    await refreshRate();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("does not call the service while offline", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    mockRate(4300);
    await refreshRate({ force: true });
    expect(fetch).not.toHaveBeenCalled();
  });
});
