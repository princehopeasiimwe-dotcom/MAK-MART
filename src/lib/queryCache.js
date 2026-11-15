// A tiny in-memory cache that makes pages feel instant.
//
// Pages show what was loaded last time straight away, then quietly fetch fresh
// data in the background and swap it in. Nothing is stored on disk, and every
// visit still asks the server, so people never see data that is permanently stale.

const store = new Map();     // key -> { data, time }
const inflight = new Map();  // key -> Promise (so two components share one request)
let version = 0;             // bumped by invalidate() so late, outdated answers are dropped

export function peekEntry(key) {
  return store.get(key) || null;
}

export function peek(key) {
  const entry = store.get(key);
  return entry ? entry.data : undefined;
}

export function setCached(key, data) {
  store.set(key, { data, time: Date.now() });
}

// Fetch with the cache. `force` skips a request that is already running
// (used right after someone edits something, so they get the new data).
export function fetchCached(key, fetcher, { force = false } = {}) {
  if (!force && inflight.has(key)) return inflight.get(key);

  const startedAt = version;
  const promise = Promise.resolve()
    .then(fetcher)
    .then((data) => {
      if (startedAt === version) setCached(key, data);
      return data;
    })
    .finally(() => {
      if (inflight.get(key) === promise) inflight.delete(key);
    });

  inflight.set(key, promise);
  return promise;
}

// Forget everything whose key starts with the prefix (or everything, with no prefix).
export function invalidate(prefix = "") {
  version += 1;
  for (const key of [...store.keys()]) {
    if (key.startsWith(prefix)) store.delete(key);
  }
  for (const key of [...inflight.keys()]) {
    if (key.startsWith(prefix)) inflight.delete(key);
  }
}

// Warm the cache ahead of time. Never throws.
export function prefetchData(key, fetcher) {
  if (store.has(key) || inflight.has(key)) return;
  fetchCached(key, fetcher).catch(() => {});
}
