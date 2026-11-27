const crypto = require('crypto');
const cache = require('../runtime/cache.ts');
const { getTorBoxDownloads, getTorBoxFiles, getTorBoxStreamLink, getTorBoxPlaybackStatus } = require('./torbox.ts');
const { getRealDebridDownloads, getRealDebridFiles, getRealDebridStreamLink } = require('./realdebrid.ts');
const alldebrid = require('./alldebrid.ts');
const premiumize = require('./premiumize.ts');
const debridlink = require('./debridlink.ts');
const offcloud = require('./offcloud.ts');
const webdav = require('./webdav.ts');
const keyRejection = require('./key-rejection.ts');
const { isKeyRejection } = require('./key-check.ts');
const altmount = require('./altmount.ts');
const nzbdav = require('./nzbdav.ts');
const stremthru = require('./stremthru.ts');

// Single source of truth for provider UI + manifests + cache keys.
// `cat` = catalog id prefix (torbox-movies, rd-movies, ...).
// `key` = the config field holding the API key.
export interface ProviderMetaRow {
  id: string; label: string; short: string; logo: string; cat: string; key: string; badge: string;
}
const PROVIDER_META: Record<string, ProviderMetaRow> = {
  torbox:     { id: 'torbox',     label: 'TorBox',      short: 'TB', logo: '/provider-logos/torbox.png',     cat: 'torbox', key: 'torboxApiKey', badge: 'tb' },
  realdebrid: { id: 'realdebrid', label: 'Real-Debrid', short: 'RD', logo: '/provider-logos/realdebrid.svg', cat: 'rd',     key: 'rdApiKey',      badge: 'rd' },
  alldebrid:  { id: 'alldebrid',  label: 'AllDebrid',   short: 'AD', logo: '/provider-logos/alldebrid.png',  cat: 'ad',     key: 'adApiKey',      badge: 'ad' },
  premiumize: { id: 'premiumize', label: 'Premiumize',  short: 'PM', logo: '/provider-logos/premiumize.svg', cat: 'pm',     key: 'pmApiKey',      badge: 'pm' },
  debridlink: { id: 'debridlink', label: 'Debrid-Link', short: 'DL', logo: '/provider-logos/debridlink.svg', cat: 'dl',     key: 'dlApiKey',      badge: 'dl' },
  offcloud:   { id: 'offcloud',   label: 'Offcloud',    short: 'OC', logo: '/provider-logos/offcloud.svg',   cat: 'oc',     key: 'ocApiKey',      badge: 'oc' },
  // Self-host only (WEBDAV_SOURCE=on): the user's own WebDAV server. Its
  // secret is three fields (address, user, password); `key` is the address.
  webdav:     { id: 'webdav',     label: 'WebDAV',      short: 'DAV', logo: '/provider-logos/webdav.svg',   cat: 'dav',    key: 'webdavUrl',     badge: 'dav' },
  // Usenet streaming services: their own WebDAV mount is the library, and
  // playback streams through LeLibrary. No public URL or proxy flag needed.
  altmount:   { id: 'altmount',   label: 'AltMount',    short: 'AM',  logo: '/provider-logos/altmount.png', cat: 'am',     key: 'altmountUrl',   badge: 'am' },
  nzbdav:     { id: 'nzbdav',     label: 'NZBDav',      short: 'NZB', logo: '/provider-logos/nzbdav.svg',   cat: 'nzbdav', key: 'nzbdavUrl',     badge: 'nzbdav' },
  stremthru:  { id: 'stremthru',  label: 'StremThru Newz', short: 'ST', logo: '/provider-logos/stremthru-newz.png', cat: 'st', key: 'stremthruUrl', badge: 'st' },
};
const PROVIDER_ORDER = ['torbox', 'realdebrid', 'alldebrid', 'premiumize', 'debridlink', 'offcloud', 'webdav', 'altmount', 'nzbdav', 'stremthru'];

// DAV services must never put their address, login or key in a log line. Their
// adapters already convert request failures to a short code; this keeps the
// provider fan-out to that code even if a different error slips through.
const DAV_PROVIDER_IDS = new Set(['webdav', 'altmount', 'nzbdav', 'stremthru']);
function providerFailureDetail(id: string, err: any): string {
  if (DAV_PROVIDER_IDS.has(id)) return String((err && err.code) || 'unreachable');
  return String((err && err.message) || 'failed');
}

// item.source → provider id (torrents/usenet/webdl all live on TorBox)
const SOURCE_TO_PROVIDER: Record<string, string | null> = {
  torrent: 'torbox',
  usenet: 'torbox',
  webdl: 'torbox',
  realdebrid: 'realdebrid',
  alldebrid: 'alldebrid',
  premiumize: 'premiumize',
  debridlink: 'debridlink',
  offcloud: 'offcloud',
  webdav: 'webdav',
  altmount: 'altmount',
  nzbdav: 'nzbdav',
  stremthru: 'stremthru',
};

// Is this provider usable for a config? WebDAV also needs the self-host
// switch and a valid address; every other provider just needs its key.
function hasProviderKey(config: any, id: string) {
  if (id === 'webdav') return webdav.davConnection(config) !== null;
  if (id === 'altmount') return altmount.enabled(config);
  if (id === 'nzbdav') return nzbdav.enabled(config);
  if (id === 'stremthru') return stremthru.enabled(config);
  return Boolean(config[PROVIDER_META[id].key]);
}

// The value that identifies a provider's library in the scope id. WebDAV uses
// address + user (not the password), so a new password keeps the library.
function scopeValue(config: any, id: string) {
  if (id === 'webdav') return webdav.davConnection(config).scopeSeed;
  if (id === 'altmount') return altmount.connection(config)?.scopeSeed || '';
  if (id === 'nzbdav') return nzbdav.connection(config)?.scopeSeed || '';
  if (id === 'stremthru') return stremthru.connection(config)?.scopeSeed || '';
  return config[PROVIDER_META[id].key];
}

// TorBox lists three kinds of download. `torboxSources` on the config limits
// the library to some of them (issue #16: usenet only). Absent, empty or
// unrecognised means all three, so existing setups are unchanged.
const TORBOX_SOURCES = ['torrent', 'usenet', 'webdl'];

function torboxSources(config: any = {}) {
  const raw = config.torboxSources;
  const list = Array.isArray(raw) ? raw : (typeof raw === 'string' ? raw.split(',') : []);
  const picked = TORBOX_SOURCES.filter(source => list.some((v: any) => typeof v === 'string' && v.trim() === source));
  return picked.length ? picked : TORBOX_SOURCES.slice();
}

// Stable short id of a non-default selection ('' when every source is on),
// for cache keys and change detection.
function torboxSourcesKey(config: any = {}) {
  const picked = torboxSources(config);
  return picked.length === TORBOX_SOURCES.length ? '' : picked.join(',');
}

// Drop TorBox downloads whose source the config leaves out. Other providers'
// items pass through. Keeps the non-enumerable `failedProviders` marker.
function filterTorboxSources(config: any, downloads: any) {
  if (!Array.isArray(downloads) || !torboxSourcesKey(config)) return downloads;
  const allowed = new Set(torboxSources(config));
  const out = downloads.filter((d: any) => !TORBOX_SOURCES.includes(d?.source) || allowed.has(d.source));
  const failed = (downloads as any).failedProviders;
  if (failed) Object.defineProperty(out, 'failedProviders', { value: failed, enumerable: false });
  return out;
}

function providerBySource(source: any) {
  return SOURCE_TO_PROVIDER[source] || null;
}

function providerByCat(prefix: any) {
  for (const id of PROVIDER_ORDER) if (PROVIDER_META[id].cat === prefix) return id;
  return null;
}

// Resolve the active provider ids for a config. Handles the legacy single
// values ('torbox', 'realdebrid', 'both') and the new comma-separated set.
// Only providers that actually have a key configured count as active.
function activeProviders(config: any = {}) {
  // Coerce defensively: config tokens are arbitrary user-supplied JSON, and a
  // crafted non-string `provider` used to throw on `.trim()` and take the
  // whole process down via an unhandled async rejection. Even String() can
  // throw on objects with a poisoned toString, so only strings/numbers pass.
  const p = config.provider;
  const raw = typeof p === 'string' ? p.trim() : (typeof p === 'number' ? String(p) : '');
  let ids: string[];
  if (!raw) {
    // v5.5 setups keep provider keys in a sealed store and may not carry the
    // legacy `provider` selection: infer it from key presence so a saved key
    // is usable. Legacy tokens always carry `provider`, so they never reach
    // this branch and behave exactly as before.
    ids = PROVIDER_ORDER.filter(id => hasProviderKey(config, id));
  }
  else if (raw === 'both') ids = ['torbox', 'realdebrid'];
  else ids = raw.split(',').map(s => s.trim()).filter(Boolean);
  return PROVIDER_ORDER.filter(id => ids.includes(id) && hasProviderKey(config, id));
}

// Stable per-user key from the sorted id:key pairs: a full hash, never a
// plain key fragment (replaces the old slice(-6) namespace).
function getUserKey(config: any = {}) {
  const pairs = activeProviders(config)
    .map(id => `${id}:${scopeValue(config, id)}`)
    .sort()
    .join('|');
  if (!pairs) return '';
  return crypto.createHash('sha256').update(pairs).digest('hex').slice(0, 12);
}

// A 401/403 means the key is dead (wrong, banned, revoked): asking the
// provider again cannot fix it. Fail fast locally so a rejected setup stops
// hammering the provider on every title, stream and search; the cooldown
// matches the engine's scope pause, and a changed key resumes at once.
function rejectionError(id: string): Error {
  return new Error(`${PROVIDER_META[id].label} authentication failed (rejected)`);
}

// What an error says about the key: 'definitive' parks immediately (a 401,
// or a body naming the key as invalid), 'counted' records a strike that only
// parks on repetition (a bare 403 also happens during provider outages, and
// adapters discard the body that would tell them apart). Anything else is a
// plain failure: rethrown untouched, no strike.
function authSignal(err: any): 'definitive' | 'counted' | null {
  const message = String(err?.message || '');
  const status = Number(err?.response?.status ?? err?.status) || parseStatusFromMessage(message);
  if (status === 401) return 'definitive';
  if (/bad_token|apikey is invalid|invalid [^.]*key|API key invalid/i.test(message)) return 'definitive';
  if (status === 403 || isKeyRejection(message)) return 'counted';
  return null;
}

// TorBox folds the HTTP status into its message ("... failed (403)"); the
// adapters do not attach it. Recover it so a 401 still parks at once.
function parseStatusFromMessage(message: string): number {
  const match = /\((401|403)\)\s*$/.exec(message);
  return match ? Number(match[1]) : 0;
}

// Normalize an auth failure so the engine pause and the setup banner trigger
// on it whatever the adapter's wording was.
function normalizeAuthError(id: string, err: any): Error {
  if (isKeyRejection(err?.message)) return err;
  const wrapped = new Error(`${PROVIDER_META[id].label} authentication failed`);
  (wrapped as any).cause = err;
  return wrapped;
}

// A counted-but-unparked strike must not look like a rejection: the message
// stays free of auth wording so the engine does not pause the scope and the
// setup does not alarm on what may be a provider blip.
function desensitizeError(id: string, err: any): Error {
  const wrapped = new Error(`${PROVIDER_META[id].label} request failed`);
  (wrapped as any).cause = err;
  return wrapped;
}

async function guardedProviderCall(id: string, key: unknown, fn: () => Promise<any>): Promise<any> {
  if (key && keyRejection.isRejected(id, key)) throw rejectionError(id);
  try {
    const out = await fn();
    if (key) keyRejection.noteSuccess(id, key);
    return out;
  } catch (err: any) {
    const signal = key ? authSignal(err) : null;
    if (!signal) throw err;
    const { parked } = keyRejection.noteRejection(id, key, signal === 'definitive') || { parked: false };
    throw parked ? normalizeAuthError(id, err) : desensitizeError(id, err);
  }
}

function debridKey(config: any, id: string): string {
  return String((config && config[PROVIDER_META[id].key]) || '');
}

// Provider ids whose key is currently parked: reading the library through
// them would only repeat a known rejection, so the setup hides their rows.
const REJECTABLE_IDS = ['torbox', 'realdebrid', 'alldebrid', 'premiumize', 'debridlink', 'offcloud'];
function rejectedProviders(config: any = {}): string[] {
  return REJECTABLE_IDS.filter((id) => {
    const key = debridKey(config, id);
    return Boolean(key) && keyRejection.isRejected(id, key);
  });
}

// Fetch downloads for a provider id (array of items with `.source` set).
async function downloadsForProvider(config: any, id: any, options: any = {}) {
  switch (id) {
    case 'torbox':     return guardedProviderCall(id, debridKey(config, id), () => getTorBoxDownloads(config.torboxApiKey, options));
    case 'realdebrid': return guardedProviderCall(id, debridKey(config, id), () => getRealDebridDownloads(config.rdApiKey));
    case 'alldebrid':  return guardedProviderCall(id, debridKey(config, id), () => alldebrid.getAlldebridDownloads(config.adApiKey));
    case 'premiumize': return guardedProviderCall(id, debridKey(config, id), () => premiumize.getPremiumizeDownloads(config.pmApiKey));
    case 'debridlink': return guardedProviderCall(id, debridKey(config, id), () => debridlink.getDebridLinkDownloads(config.dlApiKey));
    case 'offcloud':   return guardedProviderCall(id, debridKey(config, id), () => offcloud.getOffcloudDownloads(config.ocApiKey));
    case 'webdav':     return webdav.listWebdavLibrary(config, { fresh: Boolean(options.requireFresh) });
    case 'altmount':   return altmount.listAltMountLibrary(config, { fresh: Boolean(options.requireFresh) });
    case 'nzbdav':     return nzbdav.listNzbDavLibrary(config, { fresh: Boolean(options.requireFresh) });
    case 'stremthru':  return stremthru.listStremThruLibrary(config, { fresh: Boolean(options.requireFresh) });
    default:           return [];
  }
}

// Downloads cache key, scoped to the user so one user's library never leaks.
// The in-memory index (tmdbindex) already caches per-user matches; this caches
// the RAW provider downloads so the discovery owned-bridge can answer "does the
// user own this?" without re-hitting TorBox/Real-Debrid on every tt: request.
const DOWNLOADS_TTL = 10 * 60; // 10 minutes
// One slow provider refresh must be shared by all requests for the same
// account. Nuvio commonly asks for the same title more than once while a
// detail page opens; without this guard each request could start a separate
// multi-page TorBox download scan.
const downloadsInFlight = new Map();

function downloadsCacheKey(config: any = {}) {
  const userKey = getUserKey(config);
  if (!userKey) return null;
  // A limited TorBox selection gets its own snapshot: a library sync seeds
  // the cache with its already-filtered list.
  return cache.makeKey('dlcache', userKey, torboxSourcesKey(config));
}

async function getCachedDownloads(config: any = {}) {
  const key = downloadsCacheKey(config);
  if (!key) return null;
  const cached = await cache.get(key);
  // Empty snapshots from older provider failures must never keep a library
  // blank. Successful non-empty snapshots remain the normal fast path.
  return Array.isArray(cached) && cached.length === 0 ? null : cached;
}

async function setCachedDownloads(config: any = {}, downloads: any) {
  const key = downloadsCacheKey(config);
  if (!key) return;
  // Do not persist an empty snapshot. It may be a real empty account, but
  // preserving a previous library is safer than treating a transient outage
  // as destructive state.
  if (!Array.isArray(downloads) || downloads.length === 0) return;
  await cache.set(key, downloads, DOWNLOADS_TTL);
}

// Fetch downloads from all active providers (or only the listed subset).
// One provider failing must not empty the others.
// When `useCache` is true (default) and a fresh-enough copy exists in Redis,
// it returns that instead of hitting the providers: the discovery owned-bridge
// uses this so every tt: stream request doesn't re-fetch 500+ TorBox downloads.
// TorBox source limits (`torboxSources`) apply to the result, cached or live.
async function fetchDownloads(config: any = {}, options: { only?: string[] | null; useCache?: boolean; requireFresh?: boolean } = {}) {
  return filterTorboxSources(config, await fetchAllDownloads(config, options));
}

async function fetchAllDownloads(config: any = {}, { only = null, useCache = true, requireFresh = false }: { only?: string[] | null; useCache?: boolean; requireFresh?: boolean } = {}) {
  if (useCache) {
    try {
      const cached = await getCachedDownloads(config);
      if (Array.isArray(cached)) return cached;
    } catch { /* cache miss: fall through to live fetch */ }
  }
  const userKey = getUserKey(config);
  const requestKey = `${userKey}:${only?.slice().sort().join(',') || '*'}:${requireFresh ? 'fresh' : 'stale-ok'}`;
  const existing = downloadsInFlight.get(requestKey);
  if (existing) return existing;

  const pending = (async () => {
    const list = only && only.length ? only : activeProviders(config);
    const results: any[] = [];
    const failures: any[] = [];
    await Promise.all(list.map(async id => {
      try {
        results.push(...await downloadsForProvider(config, id, { requireFresh }));
      } catch (err: any) {
        console.error(`[Providers] ${id} downloads failed (continuing): ${providerFailureDetail(id, err)}`);
        failures.push({ id, err });
      }
    }));
    // An empty account is valid, but an empty result caused by every active
    // provider failing is not. Propagate it so callers retain their last good
    // catalogue instead of caching an empty library during a TorBox backoff.
    if (list.length > 0 && failures.length === list.length) {
      throw failures[0].err;
    }
    if (useCache) {
      try { await setCachedDownloads(config, results); } catch { /* non-fatal */ }
    }
    // Which providers failed this time, so a library sync keeps their rows
    // instead of removing them (a NAS asleep next to a working TorBox).
    Object.defineProperty(results, 'failedProviders', { value: failures.map((failure) => failure.id), enumerable: false });
    return results;
  })();
  downloadsInFlight.set(requestKey, pending);
  try { return await pending; } finally { downloadsInFlight.delete(requestKey); }
}

// Keep only downloads that belong to one provider.
function downloadsFor(downloads: any, providerId: any) {
  return downloads.filter((d: any) => providerBySource(d.source) === providerId);
}

async function getFiles(config: any, item: any) {
  const id = providerBySource(item.source);
  try {
    if (id === 'torbox')     return await guardedProviderCall(id, debridKey(config, id), () => getTorBoxFiles(config.torboxApiKey, item.source, item.id));
    if (id === 'realdebrid') return await guardedProviderCall(id, debridKey(config, id), () => getRealDebridFiles(config.rdApiKey, item.id));
    if (id === 'alldebrid')  return await guardedProviderCall(id, debridKey(config, id), () => alldebrid.getAlldebridFiles(config.adApiKey, item.id));
    if (id === 'premiumize') return await guardedProviderCall(id, debridKey(config, id), () => premiumize.getPremiumizeFiles(config.pmApiKey, item.id));
    if (id === 'debridlink') return await guardedProviderCall(id, debridKey(config, id), () => debridlink.getDebridLinkFiles(config.dlApiKey, item.id));
    if (id === 'offcloud')   return await guardedProviderCall(id, debridKey(config, id), () => offcloud.getOffcloudFiles(config.ocApiKey, item.id));
    if (id === 'webdav')     return webdav.getWebdavFiles(config, item);
    if (id === 'altmount')   return altmount.getAltMountFiles(config, item);
    if (id === 'nzbdav')     return nzbdav.getNzbDavFiles(config, item);
    if (id === 'stremthru')  return stremthru.getStremThruFiles(config, item);
  } catch (e) { /* ignore */ }
  return [];
}

async function getStreamLink(config: any, item: any, fileId: any) {
  const id = providerBySource(item.source);
  try {
    if (id === 'torbox')     return await guardedProviderCall(id, debridKey(config, id), () => getTorBoxStreamLink(config.torboxApiKey, item.source, item.id, fileId));
    if (id === 'realdebrid') return await guardedProviderCall(id, debridKey(config, id), () => getRealDebridStreamLink(config.rdApiKey, item.id, fileId));
    if (id === 'alldebrid')  return await guardedProviderCall(id, debridKey(config, id), () => alldebrid.getAlldebridStreamLink(config.adApiKey, item.id, fileId));
    if (id === 'premiumize') return await guardedProviderCall(id, debridKey(config, id), () => premiumize.getPremiumizeStreamLink(config.pmApiKey, item.id, fileId));
    if (id === 'debridlink') return await guardedProviderCall(id, debridKey(config, id), () => debridlink.getDebridLinkStreamLink(config.dlApiKey, item.id, fileId));
    if (id === 'offcloud')   return await guardedProviderCall(id, debridKey(config, id), () => offcloud.getOffcloudStreamLink(config.ocApiKey, item.id, fileId));
    // WebDAV has no provider link: playback streams through LeLibrary
    // (routes/stream.ts handleOwnedPlay -> webdav.proxyWebdavFile).
  } catch (e) { /* ignore */ }
  return null;
}

// Return privacy-safe, user-facing playback state only for providers that were
// actually attempted. Provider adapters keep credentials and anonymous cache
// identities private; callers receive only a label and rounded retry time.
async function getPlaybackRateLimits(config: any = {}, providerIds: string[] = []) {
  const attempted = new Set(providerIds);
  const notices: any[] = [];
  if (attempted.has('torbox') && config.torboxApiKey && !keyRejection.isRejected('torbox', config.torboxApiKey)) {
    const status = await getTorBoxPlaybackStatus(config.torboxApiKey);
    if (status?.rateLimited) notices.push({ ...(status as Record<string, unknown>), label: (PROVIDER_META as Record<string, ProviderMetaRow>).torbox.label });
  }
  return notices;
}

export interface IndexApi {
  // implemented below as providersApi;
  PROVIDER_META: any;
  PROVIDER_ORDER: any;
  providerBySource: any;
  providerByCat: any;
  activeProviders: any;
  getUserKey: any;
  fetchDownloads: any;
  getCachedDownloads: any;
  setCachedDownloads: any;
  torboxSources: any;
  torboxSourcesKey: any;
  filterTorboxSources: any;
  downloadsFor: any;
  getFiles: any;
  getStreamLink: any;
  rejectedProviders: any;
  getPlaybackRateLimits: any;
}

const providersApi = {
  PROVIDER_META,
  PROVIDER_ORDER,
  providerBySource,
  providerByCat,
  activeProviders,
  getUserKey,
  fetchDownloads,
  getCachedDownloads,
  setCachedDownloads,
  torboxSources,
  torboxSourcesKey,
  filterTorboxSources,
  downloadsFor,
  getFiles,
  getStreamLink,
  getPlaybackRateLimits,
  rejectedProviders,
};

module.exports = providersApi satisfies IndexApi;
