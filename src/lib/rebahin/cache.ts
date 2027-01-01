interface CacheEntry<T> {
  value: T;
  expires: number;
}

const store = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

/**
 * Small in-memory TTL cache for upstream pages. Errors are never cached, but an
 * expired entry is kept as a stale fallback so a transient upstream failure
 * (520/timeout) does not break a page that loaded moments earlier.
 */
export async function cached<T>(
  key: string,
  ttlMs: number,
  fn: () => Promise<T>,
): Promise<T> {
  const hit = store.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as T;

  let task = inflight.get(key) as Promise<T> | undefined;
  if (!task) {
    task = fn().finally(() => {
      if (inflight.get(key) === task) inflight.delete(key);
    });
    inflight.set(key, task);
    task.then(
      (value) => store.set(key, { value, expires: Date.now() + ttlMs }),
      () => {},
    );
  }

  // Page-level caches (>= 60s TTL) are served stale while the refresh runs in
  // the background, so repeat visits are instant even when upstream is slow.
  if (hit && ttlMs >= 60_000) return hit.value as T;

  try {
    return await task;
  } catch (error) {
    if (hit) return hit.value as T;
    throw error;
  }
}

export function peekCache<T>(key: string): T | undefined {
  const hit = store.get(key);
  if (!hit || hit.expires <= Date.now()) return undefined;
  return hit.value as T;
}

export function setCache<T>(key: string, value: T, ttlMs: number): void {
  store.set(key, { value, expires: Date.now() + ttlMs });
}

export const TTL = {
  domain: 15 * 60_000,
  home: 10 * 60_000,
  list: 10 * 60_000,
  detail: 30 * 60_000,
  search: 5 * 60_000,
  static: 60 * 60_000,
  stream: 30_000,
} as const;
