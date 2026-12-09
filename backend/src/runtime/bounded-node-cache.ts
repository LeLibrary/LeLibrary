// Bounded wrapper for node-cache instances. node-cache's own `maxKeys` throws
// on overflow instead of evicting, so the long-lived metadata caches had no
// effective cap: a busy server accumulated every TMDB meta, series season and
// match result for 24 hours and hit the 2 GB V8 heap limit (2026-12-09).
//
// The wrapper keeps an insertion-order key map and drops the oldest entry
// before a new key would exceed the limit. Reads still use node-cache's own
// TTL/clone behaviour; an evicted entry is simply fetched again.
export interface BoundedNodeCacheApi {
  boundNodeCache: <T>(cache: T, max: number) => T;
}

interface CacheLike {
  has: (key: string) => boolean;
  set: (key: string, value: unknown, ttl?: number | string) => unknown;
  del: (key: string) => unknown;
}

function boundNodeCache<T>(cache: T, max: number): T {
  const target = cache as unknown as CacheLike;
  if (!target || typeof target.set !== 'function' || typeof target.del !== 'function') return cache;
  const limit = Math.max(1, Math.floor(max) || 1);
  const order = new Map<string, true>();
  const originalSet = target.set.bind(target);
  const originalDel = target.del.bind(target);

  target.set = (key: string, value: unknown, ttl?: number | string) => {
    if (!target.has(key)) {
      while (order.size >= limit) {
        const oldest = order.keys().next().value;
        if (oldest === undefined) break;
        order.delete(oldest);
        originalDel(oldest);
      }
    } else {
      order.delete(key);
    }
    order.set(key, true);
    return originalSet(key, value, ttl as never);
  };
  target.del = (key: string) => {
    order.delete(key);
    return originalDel(key);
  };
  return cache;
}

module.exports = { boundNodeCache } satisfies BoundedNodeCacheApi;
