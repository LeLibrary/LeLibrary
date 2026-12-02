// Self-host indexer boxes: one generic Torznab/Newznab client for Jackett,
// Prowlarr, Torznab and Newznab endpoints. The box URL and API key are the
// user's own secrets (sealed with the keys, never logged, never cached).
//
// Fetch-only: search returns infohash hits; playback resolves through the
// user's own debrid account and 302-redirects, exactly like the Knaben path.
// SSRF posture mirrors the AIOStreams connector core: public hosts only
// unless the operator opts in (CUSTOM_ADDONS_ALLOW_PRIVATE=on), pinned DNS,
// no redirects.
const axios = require('axios');
const { XMLParser } = require('fast-xml-parser');

const UA = 'LeLibrary/2.0 (+https://github.com/LeLibrary/LeLibrary)';

const parser = new XMLParser({
  processEntities: false,
  htmlEntities: false,
  removeNSPrefix: true,
  ignoreAttributes: false,
  parseTagValue: false,
  trimValues: true,
  isArray: (name: string) => name === 'item' || name === 'attr' || name.endsWith(':item') || name.endsWith(':attr'),
});

const BOX_TYPES = ['jackett', 'prowlarr', 'torznab', 'newznab', 'nzbhydra'] as const;

function isHash(value: any): boolean {
  return typeof value === 'string' && /^[a-f0-9]{40}$/i.test(value.trim());
}

function normalizeBaseUrl(raw: any, { allowHttp = false } = {}): URL | null {
  let text = String(raw || '').trim();
  if (!text) return null;
  let url: URL;
  try { url = new URL(text); } catch { return null; }
  if (url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:')) return null;
  if (url.username || url.password) return null;
  url.hash = '';
  url.pathname = url.pathname.replace(/\/+$/, '');
  return url;
}

// Pure: torznab attrs -> { name: value }. Exported for tests.
function attrMap(attrs: any): Record<string, string> {
  const out: Record<string, string> = {};
  const list = Array.isArray(attrs) ? attrs : [];
  for (const attr of list) {
    const name = attr?.['@_name'] ?? attr?.name;
    const value = attr?.['@_value'] ?? attr?.value;
    if (typeof name === 'string' && typeof value === 'string') out[name] = value;
  }
  return out;
}

// Pure: torznab/newznab search XML -> hits. Exported for tests (no network).
function parseResults(xml: any, limit = 50): any[] {
  let doc: any;
  try { doc = parser.parse(String(xml || '')); } catch { return []; }
  const items = doc?.rss?.channel?.item;
  if (!Array.isArray(items)) return [];
  const out = [];
  for (const item of items) {
    if (out.length >= limit) break;
    const attrs = attrMap(item?.attr);
    const hash = String(attrs['infohash'] || '').trim().toLowerCase();
    const name = String(item?.title || '').slice(0, 300);
    if (!isHash(hash) || !name) continue;
    const size = Number(item?.size ?? attrs['size']);
    const seeders = Number(attrs['seeders'] ?? item?.seeders);
    out.push({
      hash,
      name,
      size: Number.isFinite(size) && size > 0 ? size : undefined,
      seeders: Number.isFinite(seeders) && seeders > 0 ? seeders : 0,
      tracker: 'Indexer box',
    });
  }
  return out;
}

async function callApi(base: URL, apiKey: string, params: Record<string, string>, timeoutMs: number, lookup?: any): Promise<string | null> {
  const url = `${base.toString()}/api?${new URLSearchParams({ apikey: apiKey, ...params }).toString()}`;
  try {
    const res = await axios.get(url, {
      ...(lookup ? { lookup } : {}),
      timeout: timeoutMs,
      maxContentLength: 4 * 1024 * 1024,
      maxRedirects: 0,
      validateStatus: (s: any) => s >= 200 && s < 300,
      headers: { 'User-Agent': UA, Accept: 'application/xml' },
    });
    if (res.status !== 200 || typeof res.data !== 'string') return null;
    return res.data;
  } catch {
    return null;
  }
}

async function lookupFor(hostname: string): Promise<any> {
  try {
    const aio = require('../aiostreams.ts');
    const allowPrivate = typeof aio?.allowPrivateHosts === 'function' ? aio.allowPrivateHosts() : false;
    return await aio.pinnedLookup(hostname, { allowPrivate });
  } catch {
    return null;
  }
}

// Verify a box without storing anything: caps must answer and name a feed.
async function verifyIndexer(input: any, { timeoutMs = 8000 } = {}): Promise<{ ok: boolean; name?: string; error?: string }> {
  const type = String(input?.type || '').toLowerCase();
  if (!(BOX_TYPES as readonly string[]).includes(type)) return { ok: false, error: 'unknown_type' };
  const apiKey = String(input?.apiKey || '').trim();
  if (!apiKey || apiKey.length > 512) return { ok: false, error: 'missing_key' };
  let allowPrivate = false;
  try { allowPrivate = require('../aiostreams.ts').allowPrivateHosts(); } catch { allowPrivate = false; }
  const base = normalizeBaseUrl(input?.url, { allowHttp: allowPrivate });
  if (!base) return { ok: false, error: 'invalid_url' };
  const lookup = await lookupFor(base.hostname);
  if (!lookup) return { ok: false, error: 'blocked_host' };
  const xml = await callApi(base, apiKey, { t: 'caps' }, timeoutMs, lookup);
  if (!xml) return { ok: false, error: 'unreachable' };
  let doc: any;
  try { doc = parser.parse(xml); } catch { return { ok: false, error: 'bad_response' }; }
  if (!doc?.caps) return { ok: false, error: 'not_an_indexer' };
  return { ok: true };
}

function searchParams(media: any): Record<string, string> {
  const title = String(media?.title || '').trim();
  const out: Record<string, string> = { t: 'search', q: title };
  if (media?.type === 'series') {
    out['t'] = 'tvsearch';
    out['q'] = title;
    if (Number.isFinite(Number(media?.season))) out['season'] = String(media.season);
    if (Number.isFinite(Number(media?.episode))) out['ep'] = String(media.episode);
  } else {
    out['t'] = 'movie';
    out['q'] = title;
  }
  if (media?.imdbId) out['imdbid'] = String(media.imdbId).replace(/^tt/, '');
  return out;
}

async function searchIndexer(box: any, media: any, { timeoutMs = 8000, limit = 50, onOutcome }: { timeoutMs?: number; limit?: number; onOutcome?: (err: any) => void } = {}): Promise<any[]> {
  const type = String(box?.type || '').toLowerCase();
  if (!(BOX_TYPES as readonly string[]).includes(type)) return [];
  const apiKey = String(box?.apiKey || '').trim();
  if (!apiKey) return [];
  let allowPrivate = false;
  try { allowPrivate = require('../aiostreams.ts').allowPrivateHosts(); } catch { allowPrivate = false; }
  const base = normalizeBaseUrl(box?.url, { allowHttp: allowPrivate });
  if (!base || !String(media?.title || '').trim()) return [];
  const lookup = await lookupFor(base.hostname);
  if (!lookup) { onOutcome?.(new Error('blocked_host')); return []; }
  const xml = await callApi(base, apiKey, searchParams(media), timeoutMs, lookup);
  if (!xml) { onOutcome?.(new Error('unreachable')); return []; }
  return parseResults(xml, limit);
}

export interface TorznabApi {
  BOX_TYPES: readonly string[];
  normalizeBaseUrl: any;
  attrMap: any;
  parseResults: any;
  searchParams: any;
  verifyIndexer: any;
  searchIndexer: any;
}

module.exports = {
  BOX_TYPES,
  normalizeBaseUrl,
  attrMap,
  parseResults,
  searchParams,
  verifyIndexer,
  searchIndexer,
} satisfies TorznabApi;
