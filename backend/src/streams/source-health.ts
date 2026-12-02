// Shared source health for the outbound stream fan-out.
//
// One broken source used to look exactly like "no streams": a 403/429 was
// counted as a successful answer and a timeout was swallowed into []. The
// AIOStreams connector already had failure memory and cooldown; this is the
// same idea for every other source, keyed by source id + a hash of the setup
// config so one person's settings never cool down another person's sources.
// Only hashes are stored: no key value ever reaches this map.
const { boundedSet } = require('../runtime/bounded-map.ts') as {
  boundedSet: <K, V>(map: Map<K, V>, key: K, value: V, max: number, isStale?: (value: V) => boolean) => Map<K, V>;
};
const { hashShort } = require('../runtime/cache-fingerprint.ts') as { hashShort: (value: unknown) => string };

export interface SourceHealthApi {
  recordOutcome: (sourceId: string, config: unknown, outcome: 'ok' | 'error' | 'ratelimit', retryAfterMs?: number, now?: number) => void;
  isCoolingDown: (sourceId: string, config: unknown, now?: number) => boolean;
  resetSourceHealth: () => void;
  sourceHealthSnapshot: () => { source: string; fails: number; until: number }[];
  MAX_COOLDOWN_MS: number;
}

interface Health { fails: number; until: number }

const HEALTH = new Map<string, Health>();
const MAX_ENTRIES = 2000;
const FAIL_THRESHOLD = 2;
const DEFAULT_COOLDOWN_MS = 2 * 60_000;
const MAX_COOLDOWN_MS = 10 * 60_000;

function sourceKey(sourceId: string, config: unknown): string {
  return `${sourceId}:${hashShort(JSON.stringify(config ?? {}))}`;
}

function recordOutcome(sourceId: string, config: unknown, outcome: 'ok' | 'error' | 'ratelimit', retryAfterMs?: number, now = Date.now()): void {
  const key = sourceKey(sourceId, config);
  if (outcome === 'ok') { HEALTH.delete(key); return; }
  const current = HEALTH.get(key) ?? { fails: 0, until: 0 };
  const currentFails = current.until > now ? 0 : current.fails;
  const retry = Number(retryAfterMs);
  const hasRetry = Number.isFinite(retry) && retry > 0;
  const fails = currentFails + 1;
  // A 429 is a failure on its own: a provider that rate-limits must be skipped
  // for a cooldown even when it does not send a Retry-After header.
  const immediate = outcome === 'ratelimit' || hasRetry;
  const until = (immediate || fails >= FAIL_THRESHOLD)
    ? now + Math.min(MAX_COOLDOWN_MS, hasRetry ? retry : DEFAULT_COOLDOWN_MS)
    : 0;
  boundedSet(HEALTH, key, { fails: until ? 0 : fails, until }, MAX_ENTRIES,
    (value) => value.until < now - MAX_COOLDOWN_MS);
}

function isCoolingDown(sourceId: string, config: unknown, now = Date.now()): boolean {
  const entry = HEALTH.get(sourceKey(sourceId, config));
  return !!entry && entry.until > now;
}

function resetSourceHealth(): void {
  HEALTH.clear();
}

function sourceHealthSnapshot(): { source: string; fails: number; until: number }[] {
  return [...HEALTH.entries()].map(([key, value]) => {
    const separator = key.indexOf(':');
    return { source: key.slice(0, separator), fails: value.fails, until: value.until };
  });
}

module.exports = {
  recordOutcome, isCoolingDown, resetSourceHealth, sourceHealthSnapshot, MAX_COOLDOWN_MS,
} satisfies SourceHealthApi;
