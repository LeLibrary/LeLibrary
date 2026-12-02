// Debrid cache status for the hashes LeLibrary finds itself.
//
// The rows from Knaben, the native public indexes and the user's own
// Torznab/Newznab boxes are torrent hashes resolved later on the debrid
// account, so they carry no cache flag of their own. "Cached only" therefore
// had nothing to filter on and "Strictly cached" had to drop them all (issue
// #29). This module asks the provider's own cache endpoint in one batch so
// those rows get the same cached/uncached truth the community addons report.
//
// Only providers with a usable endpoint are checked: TorBox, Real-Debrid and
// Premiumize. AllDebrid removed /magnet/instant, and Debrid-Link/Offcloud have
// no batch check, so their rows stay unknown (strict keeps dropping them).
const axios = require('axios');
const cache = require('../runtime/cache.ts');
const { hashShort } = require('../runtime/cache-fingerprint.ts');

export interface CacheStatusApi {
  checkCacheStatus: any;
  annotateCacheStatus: any;
  cacheCheckProviders: any;
}

// Provider id -> the config field holding its key. Kept local so this module
// never requires providers/index.ts (which requires every adapter).
const KEY_FIELDS: Record<string, string> = {
  torbox: 'torboxApiKey',
  realdebrid: 'rdApiKey',
  premiumize: 'pmApiKey',
};

// One request covers a stream list; more than this is noise, and the
// provider endpoints cap around 100 anyway.
const MAX_HASHES = 60;
// The check rides on top of the source fetch, so it must never eat the whole
// search budget. Callers pass what is left; this is the ceiling.
const TIMEOUT_MS = 4000;
const MIN_TIMEOUT_MS = 750;
// A cache hit is cheap but a provider cache is re-checked hourly server-side,
// so 15 minutes is a good balance between freshness and API calls.
const STATUS_TTL_SEC = 15 * 60;

const isHash = (hash: unknown) => /^[a-f0-9]{40}$/.test(String(hash || ''));

// TorBox: GET /torrents/checkcached?hash=h1,h2&format=list
async function checkTorbox(apiKey: string, hashes: string[], timeoutMs: number): Promise<Map<string, boolean> | null> {
  const res = await axios.get('https://api.torbox.app/v1/api/torrents/checkcached', {
    params: { hash: hashes.join(','), format: 'list' },
    headers: { Authorization: `Bearer ${apiKey}` },
    timeout: timeoutMs,
    validateStatus: (status: number) => status < 500,
  });
  if (res.status !== 200) return null;
  const data = res.data?.data;
  const out = new Map<string, boolean>();
  if (Array.isArray(data)) {
    const cached = new Set(data.map((entry: any) => String(typeof entry === 'string' ? entry : entry?.hash || '').toLowerCase()));
    for (const hash of hashes) out.set(hash, cached.has(hash));
    return out;
  }
  if (data && typeof data === 'object') {
    for (const hash of hashes) out.set(hash, Boolean(data[hash]));
    return out;
  }
  return null;
}

// Real-Debrid: GET /torrents/instantAvailability/{hash1}/{hash2}
async function checkRealDebrid(apiKey: string, hashes: string[], timeoutMs: number): Promise<Map<string, boolean> | null> {
  const res = await axios.get(`https://api.real-debrid.com/rest/1.0/torrents/instantAvailability/${hashes.join('/')}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    timeout: timeoutMs,
    validateStatus: (status: number) => status < 500,
  });
  if (res.status !== 200) return null;
  const data = res.data && typeof res.data === 'object' ? res.data : {};
  const out = new Map<string, boolean>();
  for (const hash of hashes) {
    const entry = data[hash];
    const rd = entry && entry.rd;
    out.set(hash, Array.isArray(rd) && rd.some((files: any) => files && Object.keys(files).length > 0));
  }
  return out;
}

// Premiumize: POST /cache/check with items[]=<hash>; the response array is
// positional, one boolean per item.
async function checkPremiumize(apiKey: string, hashes: string[], timeoutMs: number): Promise<Map<string, boolean> | null> {
  const body = new URLSearchParams();
  for (const hash of hashes) body.append('items[]', hash);
  const res = await axios.post('https://www.premiumize.me/api/cache/check', body.toString(), {
    params: { apikey: apiKey },
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    timeout: timeoutMs,
    validateStatus: (status: number) => status < 500,
  });
  if (res.status !== 200) return null;
  const list = res.data?.response;
  if (!Array.isArray(list)) return null;
  const out = new Map<string, boolean>();
  hashes.forEach((hash, index) => out.set(hash, list[index] === true));
  return out;
}

type CacheCheck = (apiKey: string, hashes: string[], timeoutMs: number) => Promise<Map<string, boolean> | null>;

const CHECKS: Record<string, CacheCheck> = {
  torbox: checkTorbox,
  realdebrid: checkRealDebrid,
  premiumize: checkPremiumize,
};

// Provider ids this module can actually answer for.
function cacheCheckProviders(): string[] {
  return Object.keys(CHECKS);
}

// pairs: [{ provider, hash }] — one entry per row. Returns a Map keyed
// "provider:hash" with true (cached) / false (not cached). Unknown pairs are
// simply absent. Never throws: a provider failure leaves those rows unknown.
async function checkCacheStatus(config: any, pairs: any[], options: any = {}): Promise<Map<string, boolean>> {
  const status = new Map<string, boolean>();
  if (!Array.isArray(pairs) || pairs.length === 0) return status;
  const wanted = Number(options.timeoutMs);
  const timeoutMs = Number.isFinite(wanted) && wanted >= 0
    ? Math.max(MIN_TIMEOUT_MS, Math.min(TIMEOUT_MS, Math.round(wanted)))
    : TIMEOUT_MS;

  const byProvider = new Map<string, string[]>();
  for (const pair of pairs) {
    const provider = String(pair?.provider || '');
    const hash = String(pair?.hash || '').toLowerCase();
    if (!CHECKS[provider] || !isHash(hash)) continue;
    const list = byProvider.get(provider) || [];
    if (!list.includes(hash) && list.length < MAX_HASHES) list.push(hash);
    byProvider.set(provider, list);
  }

  await Promise.all([...byProvider.entries()].map(async ([provider, hashes]) => {
    const apiKey = config?.[KEY_FIELDS[provider]];
    if (!apiKey) return;
    try {
      const keyHash = hashShort(apiKey);
      const keys = hashes.map(hash => cache.makeKey('cachecheck', provider, keyHash, hash));
      // mget returns a Map keyed by the full cache key, not a positional
      // array. Reading it as an array made every cached answer look unknown.
      const stored = await cache.mget(keys).catch(() => new Map());
      const unknown: { hash: string; key: string }[] = [];
      hashes.forEach((hash, index) => {
        const value = stored instanceof Map ? stored.get(keys[index]) : stored?.[index];
        if (value === true || value === false) status.set(`${provider}:${hash}`, value);
        else unknown.push({ hash, key: keys[index] });
      });
      if (unknown.length === 0) return;
      const fresh = await CHECKS[provider](apiKey, unknown.map(entry => entry.hash), timeoutMs);
      if (!fresh) return;
      const writes = [];
      for (const entry of unknown) {
        const value = fresh.get(entry.hash);
        if (typeof value !== 'boolean') continue;
        status.set(`${provider}:${entry.hash}`, value);
        writes.push({ key: entry.key, value, ttl: STATUS_TTL_SEC });
      }
      if (writes.length) await cache.mset(writes).catch(() => {});
    } catch {
      /* a cache check is best effort: unknown rows stay unknown */
    }
  }));
  return status;
}

// Apply the map to rows in place. Pure apart from the rows themselves.
function annotateCacheStatus(rows: any[], status: Map<string, boolean>): any[] {
  if (!Array.isArray(rows) || status.size === 0) return rows;
  for (const row of rows) {
    const key = `${row?._debridProviderId || ''}:${row?._infoHash || ''}`;
    const value = status.get(key);
    if (typeof value === 'boolean') row.isCached = value;
  }
  return rows;
}

module.exports = { checkCacheStatus, annotateCacheStatus, cacheCheckProviders } satisfies CacheStatusApi;
