'use strict';
// "Did anything change?" before a full provider listing. A full TorBox
// listing of a 10k-item account is several MB and seconds; this probe is a
// few KB. The engine only lists in full when a
// probe says something changed, or on a safety resync.
//
// A probe answers true (changed), false (unchanged) or null (unknown: a request
// failed, or there is nothing to compare with). Unknown is never treated as
// "unchanged": the engine falls back to its normal cadence.
//
// TorBox (verified on a real account): mylist is newest first and matches the
// cached raw listing (`tb-source-v1`, written by every full listing); a request
// at offset N-1 returns exactly the cached last item when the count is
// unchanged. Real-Debrid exposes a total count header and an active count.

const FAMILIES = ['torrents', 'usenet', 'webdl'];
const MIN_HEAD = 5;
const MAX_HEAD = 64;

type Row = { id?: unknown; download_state?: unknown; download_finished?: unknown; active?: unknown };
type TorboxGet = (family: string, params: { limit: number; offset: number }) => Promise<Row[]>;

// Status only: progress moves on every poll while something downloads.
function statusOf(row: Row): string {
  return `${String(row?.id)}:${String(row?.download_state ?? '')}:${row?.download_finished === true}:${row?.active === true}`;
}

function stillMoving(row: Row): boolean {
  return row?.download_finished !== true;
}

// Enough of the newest items to cover everything still downloading.
function headWindow(rows: Row[]): number {
  let last = -1;
  for (let i = 0; i < Math.min(rows.length, MAX_HEAD); i += 1) if (stillMoving(rows[i])) last = i;
  return Math.min(rows.length, Math.max(MIN_HEAD, last + 1));
}

async function probeTorbox({ get, cached }: { get: TorboxGet; cached: (family: string) => Promise<Row[] | undefined | null> }): Promise<boolean | null> {
  try {
    for (const family of FAMILIES) {
      const previous = await cached(family);
      if (!Array.isArray(previous)) return null;
      const n = previous.length;
      if (n === 0) {
        if ((await get(family, { limit: 1, offset: 0 })).length > 0) return true;
        continue;
      }
      const boundary = await get(family, { limit: 2, offset: n - 1 });
      if (boundary.length !== 1 || String(boundary[0]?.id) !== String(previous[n - 1]?.id)) return true;
      const w = headWindow(previous);
      const head = await get(family, { limit: w, offset: 0 });
      if (head.length !== w) return true;
      for (let i = 0; i < w; i += 1) if (statusOf(head[i]) !== statusOf(previous[i])) return true;
    }
    return false;
  } catch {
    return null;
  }
}

type RdGet = (path: string, params?: Record<string, unknown>) => Promise<{ data: any; headers: Record<string, unknown> }>;

async function realDebridToken({ get }: { get: RdGet }): Promise<string | null> {
  try {
    const list = await get('/torrents', { limit: 1 });
    const active = await get('/torrents/activeCount');
    const first = Array.isArray(list.data) ? list.data[0] : null;
    const total = list.headers['x-total-count'];
    if (total == null) return null;
    return `${String(total)}|${first ? `${first.id}:${first.status}` : '-'}|${active.data && active.data.nb != null ? active.data.nb : '-'}`;
  } catch {
    return null;
  }
}

function combine(answers: (boolean | null)[]): boolean | null {
  if (answers.some((a) => a === true)) return true;
  if (answers.length && answers.every((a) => a === false)) return false;
  return null;
}

type Policy = { now: number; intervalMs: number; fullResyncMs: number; activeProbeMs: number; idleIntervalMs?: number; idleFullResyncMs?: number; rec: { lastSyncAt?: number; lastProbeAt?: number; lastRequestAt?: number; authRejectedAt?: number } };
const ACTIVE_WINDOW_MS = 60 * 60 * 1000;
// A key the provider rejected cannot start working again by being asked more
// often. Pause that scope's scans for a day (the next attempt is the retry),
// unless the person changes the key (which is a new scope) or forces a retry.
const AUTH_PAUSE_MS = 24 * 60 * 60 * 1000;

function authPaused({ now, rec }: { now: number; rec: { authRejectedAt?: number } }): boolean {
  const at = Number(rec.authRejectedAt) || 0;
  return at > 0 && now - at < AUTH_PAUSE_MS;
}

// A library opened in the last hour is "active": it gets the fast probe cadence
// because someone is looking at it. Everything else is idle and is checked on
// the much slower idle cadence. On a hosted instance with hundreds of saved
// scopes, treating every scope as active meant a full provider listing per
// scope every ten minutes, which kept a 2-vCPU box busy around the clock.
function isActive({ now, rec }: { now: number; rec: { lastRequestAt?: number } }): boolean {
  return rec.lastRequestAt != null && now - rec.lastRequestAt < ACTIVE_WINDOW_MS;
}

// Before probing: is a full sync, a probe, or nothing due?
function decideSync({ now, intervalMs, fullResyncMs, activeProbeMs, idleIntervalMs, idleFullResyncMs, rec }: Policy): 'full' | 'probe' | 'skip' {
  if (authPaused({ now, rec })) return 'skip';
  if (!rec.lastSyncAt) return 'full';
  const active = isActive({ now, rec });
  // The safety resync is frequent only for a library someone is watching. An
  // idle library still probes, but only lists in full every few hours.
  const fullEvery = active ? fullResyncMs : (idleFullResyncMs || fullResyncMs);
  if (now - rec.lastSyncAt >= fullEvery) return 'full';
  const every = active ? activeProbeMs : (idleIntervalMs || intervalMs);
  const since = rec.lastProbeAt ? now - rec.lastProbeAt : Infinity;
  return since >= every ? 'probe' : 'skip';
}

// After a probe answered. A probe that cannot tell (unknown: provider error,
// no cached listing) must not turn into a full listing every couple of
// minutes; it waits for the full-resync threshold the caller passes.
function afterProbe({ now, intervalMs, unknownIntervalMs, rec, changed }: Policy & { changed: boolean | null; unknownIntervalMs?: number }): 'full' | 'skip' {
  if (changed === true) return 'full';
  if (changed === false) return 'skip';
  const wait = Number(unknownIntervalMs) > 0 ? Number(unknownIntervalMs) : intervalMs;
  return rec.lastSyncAt && now - rec.lastSyncAt < wait ? 'skip' : 'full';
}

const defaultDeps = {
  torboxPage: (key: string, family: string, params: { limit: number; offset: number }) => require('../providers/torbox.ts').torboxListPage(key, family, params),
  torboxCached: (key: string, family: string) => require('../providers/torbox.ts').torboxCachedListing(key, family),
  rdGet: (key: string, path: string, params?: Record<string, unknown>) => require('../providers/realdebrid.ts').realDebridProbeGet(key, path, params),
  // A WebDAV library (zurg, a NAS) is asked for its shallow listing: the
  // release folders one level down, never their contents.
  webdavSig: (config: any) => require('../providers/webdav.ts').probeWebdav(config),
  altmountSig: (config: any) => require('../providers/altmount.ts').probeAltMount(config),
  nzbdavSig: (config: any) => require('../providers/nzbdav.ts').probeNzbDav(config),
  stremthruSig: (config: any) => require('../providers/stremthru.ts').probeStremThru(config),
  debridLinkSig: (key: string) => require('../providers/debridlink.ts').debridLinkProbe(key),
  offcloudSig: (key: string) => require('../providers/offcloud.ts').offcloudProbe(key),
};

// One answer for a library: every active provider is asked. Real-Debrid
// tokens are returned so the engine can keep them once a full sync succeeds.
async function probeScope(rec: { config: any; probeTokens?: Record<string, string> }, deps = defaultDeps): Promise<{ changed: boolean | null; tokens: Record<string, string> }> {
  const active: string[] = require('../providers/index.ts').activeProviders(rec.config || {});
  const answers: (boolean | null)[] = [];
  const tokens: Record<string, string> = {};
  for (const id of active) {
    if (id === 'torbox') {
      const key = rec.config.torboxApiKey;
      answers.push(await probeTorbox({ get: (family, params) => deps.torboxPage(key, family, params), cached: (family) => deps.torboxCached(key, family) }));
    } else if (id === 'webdav') {
      // A new release folder appears in the shallow listing, so a hash of it
      // answers "anything new?" without crawling a single release.
      const probe = await deps.webdavSig(rec.config || {});
      const previous = rec.probeTokens && rec.probeTokens.webdav;
      if (probe && probe.sig) tokens.webdav = probe.sig;
      answers.push(probe && previous ? probe.sig !== previous : null);
    } else if (id === 'altmount' || id === 'nzbdav' || id === 'stremthru') {
      // Same shallow-listing probe as WebDAV: one hash of the release folders.
      const probe = await (id === 'altmount' ? deps.altmountSig : id === 'nzbdav' ? deps.nzbdavSig : deps.stremthruSig)(rec.config || {});
      const previous = rec.probeTokens && rec.probeTokens[id];
      if (probe && probe.sig) tokens[id] = probe.sig;
      answers.push(probe && previous ? probe.sig !== previous : null);
    } else if (id === 'offcloud') {
      // One history signature: count plus first/last request id and status.
      const sig = await deps.offcloudSig(rec.config.ocApiKey);
      const previous = rec.probeTokens && rec.probeTokens.offcloud;
      if (sig) tokens.offcloud = sig;
      answers.push(sig == null || previous == null ? null : sig !== previous);
    } else if (id === 'debridlink') {
      // One short seedbox page: ids/status plus the page count.
      const sig = await deps.debridLinkSig(rec.config.dlApiKey);
      const previous = rec.probeTokens && rec.probeTokens.debridlink;
      if (sig) tokens.debridlink = sig;
      answers.push(sig == null || previous == null ? null : sig !== previous);
    } else if (id === 'realdebrid') {
      const key = rec.config.rdApiKey;
      const token = await realDebridToken({ get: (path, params) => deps.rdGet(key, path, params) });
      if (token) tokens.realdebrid = token;
      const previous = rec.probeTokens && rec.probeTokens.realdebrid;
      answers.push(token == null || previous == null ? null : token !== previous);
    } else {
      answers.push(null);
    }
  }
  return { changed: combine(answers), tokens };
}

export interface ChangeProbeApi {
  probeScope: typeof probeScope;
  probeTorbox: typeof probeTorbox;
  realDebridToken: typeof realDebridToken;
  combine: typeof combine;
  decideSync: typeof decideSync;
  afterProbe: typeof afterProbe;
  isActive: typeof isActive;
  headWindow: typeof headWindow;
  authPaused: typeof authPaused;
  AUTH_PAUSE_MS: number;
}

module.exports = { probeScope, probeTorbox, realDebridToken, combine, decideSync, afterProbe, isActive, headWindow, authPaused, AUTH_PAUSE_MS } satisfies ChangeProbeApi;
