// @ts-nocheck
// Index-first library engine facade + in-process background worker.
//
// Responsibilities:
//   - remember which token/config scopes exist (from any addon request)
//   - run the sync worker that reconciles provider libraries into Postgres
//   - serve catalog and search reads straight from the local index
//   - seed the owned-episode index so meta/stream requests never scan providers
//
// The index is the default core: with DATABASE_URL configured the library read,
// write and matching paths all run through here. Without a database the addon
// automatically keeps using the legacy request-time path, and
// LIBRARY_ENGINE=legacy forces that path even when a database is present.
const db = require('./db.ts');
const store = require('./store.ts');
const catalog = require('./catalog.ts');
const librarySearch = require('./search.ts');
const { syncScope } = require('./sync.ts');
const matcher = require('./matcher.ts');
const metrics = require('./metrics.ts');
const changeProbe = require('./change-probe.ts');
const providers = require('../providers/index.ts');
const builder = require('../catalog/builder.ts');
const { decodeConfig } = require('../config/token.ts');
// Persisted scopes store install capabilities, not provider keys. Resolve them
// through the same v5.5 token path used by addon requests when the worker boots.
const { resolveConfig } = require('../config/resolve-config.ts');
const { pLimit, sleep, rotateSlice } = require('./util.ts');
const { createGate } = require('./gate.ts');
const cache = require('../runtime/cache.ts');
const axios = require('axios');
const { resolveEntity } = require('./identity/resolve.ts');
const identityProviders = require('./identity/providers.ts');
const { normalizeTitle } = require('./diff.ts');
const { libraryCatalogTtl } = require('./cache-policy.ts');

const registry = new Map();
let workerTimer = null;
let drainTimer = null;
let enrichTimer = null;
let workerRunning = false;
let started = false;
let lastRunAt = null;
let lastRunMs = 0;

// One provider scan at a time per slot, process-wide. A full listing for a
// large account is tens of MB; resuming hundreds of scopes after a restart used
// to start them all at once and OOM the 3 GB hosted container.
const SYNC_CONCURRENCY = Math.max(1, parseInt(process.env.LIBRARY_SYNC_CONCURRENCY, 10) || 2);
const PROBE_CONCURRENCY = Math.max(1, parseInt(process.env.LIBRARY_PROBE_CONCURRENCY, 10) || 2);
const WARM_CONCURRENCY = Math.max(1, parseInt(process.env.LIBRARY_WARM_CONCURRENCY, 10) || 2);
const syncGate = createGate(SYNC_CONCURRENCY);
const probeGate = createGate(PROBE_CONCURRENCY);
const warmGate = createGate(WARM_CONCURRENCY);

// Background loops inspect a rotating slice of scopes instead of all of them
// on every tick. With hundreds of saved scopes, drain/enrich/genres were
// querying every scope every 10-20 s; the cursor guarantees full coverage
// within a few passes without one long query.
const DRAIN_SCOPE_BUDGET = Math.max(1, parseInt(process.env.LIBRARY_DRAIN_SCOPES, 10) || 50);
const ENRICH_SCOPE_BUDGET = Math.max(1, parseInt(process.env.LIBRARY_ENRICH_SCOPES, 10) || 50);
const GENRE_SCOPE_BUDGET = Math.max(1, parseInt(process.env.LIBRARY_GENRE_SCOPES, 10) || 50);
let drainCursor = 0;
let enrichCursor = 0;
let genreCursor = 0;

function mode() {
  return String(process.env.LIBRARY_ENGINE || 'indexed').trim().toLowerCase();
}

// The index is the default core. Any value other than "legacy"/"off" selects
// it, but only when a Postgres URL is present: without a database the addon
// keeps using the legacy request-time path instead of failing.
function isIndexed() {
  const m = mode();
  if (m === 'legacy' || m === 'off') return false;
  return db.enabled();
}

// Idle probe cadence. A library nobody has opened in the last hour does not
// need a provider check every two minutes; a hosted instance with hundreds of
// saved scopes was doing exactly that. A catalogue open sets lastRequestAt and
// moves the scope to the fast active cadence immediately.
function intervalMs() {
  return Math.max(60, parseInt(process.env.LIBRARY_SYNC_INTERVAL, 10) || 600) * 1000;
}

// A catalogue open is an explicit freshness signal. Keep it separate from the
// background sweep cadence so active users see newly-added provider items
// quickly without polling every registered account at a high frequency.
function requestSyncMinAgeMs() {
  return Math.max(10, parseInt(process.env.LIBRARY_REQUEST_SYNC_MIN_AGE, 10) || 15) * 1000;
}

// Change probe settings (library/change-probe.ts). A full provider listing
// runs only when a probe says something changed, plus this safety resync. An
// active library keeps the short safety net; an idle one lists in full only
// every few hours (idleFullResyncMs), because the probe already detects new or
// removed downloads and an on-demand probe runs when someone opens it.
function fullResyncMs() {
  return Math.max(2, parseInt(process.env.LIBRARY_FULL_RESYNC_MIN, 10) || 10) * 60 * 1000;
}

function idleFullResyncMs() {
  return Math.max(15, parseInt(process.env.LIBRARY_IDLE_FULL_RESYNC_MIN, 10) || 360) * 60 * 1000;
}

// How often a library in use (opened in the last hour) is probed.
function activeProbeMs() {
  return Math.max(10, parseInt(process.env.LIBRARY_PROBE_INTERVAL, 10) || 30) * 1000;
}

function syncOptions() {
  return {
    matchBatch: parseInt(process.env.LIBRARY_MATCH_BATCH, 10) || 50,
    matchConcurrency: parseInt(process.env.LIBRARY_MATCH_CONCURRENCY, 10) || 4,
    matchBudgetMs: parseInt(process.env.LIBRARY_MATCH_BUDGET_MS, 10) || 30000,
  };
}

// Matching is drained on its own faster cadence, without a provider fetch, so a
// large first index finishes in minutes rather than one 30s window per sync.
function drainIntervalMs() {
  return Math.max(5, parseInt(process.env.LIBRARY_DRAIN_INTERVAL, 10) || 15) * 1000;
}

function enrichIntervalMs() {
  return Math.max(5, parseInt(process.env.LIBRARY_ENRICH_INTERVAL, 10) || 20) * 1000;
}

function enrichOptions() {
  return {
    claimBatch: parseInt(process.env.LIBRARY_ENRICH_BATCH, 10) || 300,
    concurrency: parseInt(process.env.LIBRARY_ENRICH_CONCURRENCY, 10) || 3,
    maxPerPass: parseInt(process.env.LIBRARY_ENRICH_MAX_ENTITIES, 10) || 60,
  };
}

function scopeRecordFromConfig(token, config) {
  const active = providers.activeProviders(config);
  if (!active.length) return null;
  const userKey = providers.getUserKey(config);
  if (!userKey) return null;
  const opaque = !decodeConfig(token);
  return {
    scopeId: userKey,
    token,
    config,
    userKey,
    provider: active.join(','),
    tmdbApiKey: config.tmdbApiKey,
    lang: config.lang || 'en-US',
    persistedToken: opaque ? token : null,
    lastSeen: Date.now(),
    lastSyncAt: 0,
    // Projection-change fingerprint: bumped only when a sync/match pass actually
    // changes library content (see noteProjectionChange). The catalog result
    // cache keys on this instead of lastSyncAt, so routine no-change syncs keep
    // serving cached pages instead of forcing a ~400ms full-row rebuild.
    catalogFp: 0,
    syncing: null,
    force: false,
    // Set when a provider rejected the key: decideSync then skips this scope
    // for a day instead of hammering it on every tick.
    authRejectedAt: 0,
  };
}

// Cheap, synchronous registration. Called from addon routes; never awaits the
// database on the request path.
//
// `resuming` is used by resumePersisted() at boot: the scope already exists in
// the database, so there is nothing to persist and no reason to start a scan
// here. The bounded worker picks it up; starting one scan per persisted scope
// was the restart stampede that OOM-killed the hosted container.
function noteConfig(token, config, { resuming = false } = {}) {
  if (!isIndexed() || !config || !token) return null;
  let rec;
  try { rec = scopeRecordFromConfig(token, config); } catch { return null; }
  if (!rec) return null;

  // Setups (v5.5) that read this library: the background owned-collection
  // update (setup/franchise-autopush.ts) acts per setup.
  const scope = config.__configScope;
  const setupUuid = scope && scope.type === 'config' && scope.uuid ? String(scope.uuid).toLowerCase() : null;
  const existing = registry.get(rec.scopeId);
  if (existing) {
    if (setupUuid) (existing.setupUuids || (existing.setupUuids = new Set())).add(setupUuid);
    // A changed TorBox source selection changes what the library holds:
    // resync now instead of waiting for the next provider change.
    const sourcesChanged = providers.torboxSourcesKey(existing.config) !== providers.torboxSourcesKey(config);
    existing.token = token;
    existing.config = config;
    existing.provider = rec.provider;
    existing.tmdbApiKey = rec.tmdbApiKey;
    existing.lang = rec.lang;
    if (rec.persistedToken) existing.persistedToken = rec.persistedToken;
    existing.lastSeen = Date.now();
    if (!resuming && sourcesChanged) {
      existing.force = true;
      runSync(existing).catch(() => {});
    }
    return existing;
  }

  if (setupUuid) rec.setupUuids = new Set([setupUuid]);
  registry.set(rec.scopeId, rec);
  if (resuming) return rec;
  // Persist the scope once so the worker can resume it after a restart. Only an
  // opaque account token is stored (never a legacy base64 token, which embeds
  // the user's keys).
  store.touchScope(rec.scopeId, { provider: rec.provider, configToken: rec.persistedToken })
    .catch(() => {});
  store.getIdentityVersion(rec.scopeId).then((v) => { rec.identityVersion = v; }).catch(() => {});
  // First sighting: start indexing immediately, in the background.
  runSync(rec).catch(() => {});
  return rec;
}

// Fetch the first page of the owned catalogues through the normal route so the
// real pipeline runs: this builds and caches the franchise collections (which
// the legacy 2-minute loop used to warm and is disabled while indexed) and
// primes the owned catalogues. Loopback only; failures are ignored.
// After each sync, refresh the projections Nuvio will ask for first: the owned
// catalogue pages, the franchise collection, the Trending/Popular rows when
// enabled, the first-page metas, and (throttled) the discovery stream menus.
// Everything runs in the background through the normal routes so it uses the
// real pipeline and caches. Failures are ignored.
const WARM_META_LIMIT = Math.max(0, parseInt(process.env.LIBRARY_WARM_META, 10) || 24);
const WARM_STREAM_LIMIT = Math.max(0, parseInt(process.env.LIBRARY_WARM_STREAMS, 10) || 6);
const WARM_META_INTERVAL = Math.max(60, parseInt(process.env.LIBRARY_WARM_META_INTERVAL, 10) || 600);
const WARM_STREAM_INTERVAL = Math.max(60, parseInt(process.env.LIBRARY_WARM_STREAM_INTERVAL, 10) || 900);

function warmOrigin() {
  return `http://127.0.0.1:${process.env.PORT || 7860}`;
}

async function loopbackJson(rec, path, timeout = 60000) {
  try {
    const res = await axios.get(`${warmOrigin()}/${encodeURIComponent(rec.token)}${path}`, {
      timeout, validateStatus: () => true,
    });
    return res.data;
  } catch { return null; }
}

function warmEnabled(cfg, kind) {
  if (kind === 'trending') return !!(cfg.catalogTrending || cfg.catalogTrendingMovies || cfg.catalogTrendingSeries);
  if (kind === 'popular') return !!(cfg.catalogPopular || cfg.catalogPopularMovies || cfg.catalogPopularSeries);
  return true;
}

// After each sync, prime the first page of the owned catalogues in-process so
// Nuvio's first open is instant. Gated and marked background: a warm build must
// not make the scope look like an active viewer (which used to drop every
// warm scope onto the 30 s active probe cadence) and must not start another
// sync. The build itself is fire-and-forget; the gate only bounds how many run.
async function warmCatalogs(rec) {
  if (!rec || !rec.config || rec.warming) return;
  rec.warming = true;
  try {
    await warmGate(async () => {
      const types = ['movie', 'series', 'anime'];
      const enhance = require('../routes/shared.ts').posterEnhance(rec.config);
      for (const type of types) {
        try {
          await buildCatalog({
            token: rec.token,
            config: rec.config,
            type,
            sortBy: rec.config.sortBy || 'data_adicao',
            skip: 0,
            libraryIdMode: rec.config.libraryIdMode || 'torbox',
            lang: rec.lang || 'en-US',
            enhance,
            background: true,
          });
        } catch { /* non-fatal warm */ }
      }
    });
  } finally {
    rec.warming = false;
  }
}

function runSync(rec, { warm = true } = {}) {
  if (!rec) return Promise.resolve(null);
  if (rec.syncing) return rec.syncing;
  const promise = (async () => {
    try {
      const result = await syncGate(() => syncScope(rec, syncOptions()));
      if (rec.authRejectedAt) {
        rec.authRejectedAt = 0;
        console.log(`[Library] provider key accepted again (${rec.scopeId}); scans resume`);
      }
      // Probe tokens taken before this sync describe what it just listed.
      if (result && rec.pendingTokens) rec.probeTokens = { ...(rec.probeTokens || {}), ...rec.pendingTokens };
      // Only content changes invalidate catalog pages. A no-change sync leaves
      // catalogFp (and therefore every libcat result key) untouched.
      const c = result && result.counts;
      if (c && (Number(c.added || 0) + Number(c.changed || 0) + Number(c.removed || 0)) > 0) {
        noteProjectionChange(rec.scopeId);
      }
      // After each sync, warm the first page of the owned catalogues so the
      // next Nuvio open already has the warmed posters on disk/Redis. A
      // background sweep skips this: hundreds of cold builds on a restart were
      // part of the memory spike, and a real catalogue open builds on demand.
      if (warm) warmCatalogs(rec).catch(() => {});
      return result;
    } finally {
      rec.syncing = null;
      rec.lastSyncAt = Date.now();
      rec.lastProbeAt = rec.lastSyncAt;
      rec.pendingTokens = null;
      rec.force = false;
    }
  })();
  rec.syncing = promise.catch((err) => {
    // A rejected key cannot be fixed by asking again: pause this scope until
    // the key changes (or a day passes, which is the retry).
    try {
      const { isKeyRejection } = require('../providers/key-check.ts') as { isKeyRejection: (message: unknown) => boolean };
      if (isKeyRejection(err?.message)) {
        if (!rec.authRejectedAt) {
          console.log(`[Library] provider key rejected (${rec.scopeId}); pausing scans for 24h until the key changes`);
        }
        rec.authRejectedAt = Date.now();
      }
    } catch { /* the pause is best effort */ }
    console.warn(`[Library] sync failed (${rec.scopeId}):`, err.message);
    return null;
  });
  return rec.syncing;
}

// Ask the providers whether anything changed; list in full only if so (or
// when the probe cannot tell and the normal interval has passed).
async function probeThenSync(rec, { warm = false } = {}) {
  if (!rec || rec.syncing || rec.probing) return null;
  rec.probing = true;
  try {
    const now = Date.now();
    rec.lastProbeAt = now;
    const probe = await probeGate(() => changeProbe.probeScope(rec).catch(() => ({ changed: null, tokens: {} })));
    metrics.add(probe.changed === false ? 'probeUnchanged' : probe.changed === true ? 'probeChanged' : 'probeUnknown');
    const active = changeProbe.isActive({ now, rec });
    const next = changeProbe.afterProbe({
      now,
      intervalMs: intervalMs(),
      fullResyncMs: fullResyncMs(),
      activeProbeMs: activeProbeMs(),
      idleIntervalMs: intervalMs(),
      idleFullResyncMs: idleFullResyncMs(),
      // An unknown probe (provider error) waits for the safety resync instead
      // of turning into a full listing every couple of minutes.
      unknownIntervalMs: active ? fullResyncMs() : idleFullResyncMs(),
      rec,
      changed: probe.changed,
    });
    if (next === 'skip') return null;
    rec.pendingTokens = probe.tokens;
    return runSync(rec, { warm });
  } finally {
    rec.probing = false;
  }
}

async function runOnce() {  if (workerRunning) return { skipped: true };
  workerRunning = true;
  const startedAt = Date.now();
  try {
    const records = [...registry.values()];
    await pLimit(records, 2, async (rec) => {
      if (rec.syncing) return;
      if (rec.force) { await runSync(rec, { warm: false }); return; }
      const policy = { now: Date.now(), intervalMs: intervalMs(), fullResyncMs: fullResyncMs(), activeProbeMs: activeProbeMs(), idleIntervalMs: intervalMs(), idleFullResyncMs: idleFullResyncMs(), rec };
      const action = changeProbe.decideSync(policy);
      if (action === 'skip') return;
      if (action === 'probe') {
        await probeThenSync(rec, { warm: false });
        return;
      }
      await runSync(rec, { warm: false });
    });
  } finally {
    workerRunning = false;
    lastRunAt = new Date().toISOString();
    lastRunMs = Date.now() - startedAt;
  }
  return { ran: true };
}

let draining = false;
let drainRuns = 0;
let lastStuckReset = 0;
// Orphaned 'matching' claims recycle on this cadence (startup does it once;
// restarts are rare but container rebuilds orphan whole batches). Only while
// no sync is running, so an actively-processing row is never double-claimed.
const STUCK_RESET_MS = 10 * 60 * 1000;
// Drain pending metadata matches for a rotating slice of scopes, with no
// provider fetch. Runs more often than the sync loop so a cold 3k-item library
// converges quickly, but a hosted instance no longer aggregates every saved
// scope's 713k rows on every 15 s tick.
async function drainOnce() {
  if (draining) return { skipped: true };
  draining = true;
  const startedAt = Date.now();
  try {
    if (!workerRunning && Date.now() - lastStuckReset >= STUCK_RESET_MS) {
      lastStuckReset = Date.now();
      // Claims orphaned mid-batch (killed worker) sit in 'matching' forever:
      // every read path ignores that status, so the title silently vanishes
      // from catalogs and metas until the next boot. Re-pend them.
      await store.resetStuckMatches().catch(() => 0);
    }
    const options = syncOptions();
    const slice = rotateSlice([...registry.values()], drainCursor, DRAIN_SCOPE_BUDGET);
    drainCursor = slice.cursor;
    await pLimit(slice.items, 2, async (rec) => {
      if (rec.syncing) return;
      const counts = await store.counts(rec.scopeId).catch(() => null);
      if (!counts || ((counts.pending_count || 0) === 0 && (counts.retryable_count || 0) === 0 && (counts.stale_count || 0) === 0)) return;
      const ms = await matcher.matchScope(rec, {
        batch: options.matchBatch,
        concurrency: options.matchConcurrency,
        budgetMs: options.matchBudgetMs,
      });
      metrics.add('candidateSearches', ms?.candidateSearches || 0);
      metrics.add('candidateSearchDedupeHits', ms?.candidateSearchDedupeHits || 0);
      if (ms?.processed) {
        const latest = await store.counts(rec.scopeId).catch(() => null);
        await store.markQueueStats(rec.scopeId, latest).catch(() => {});
      }
      // Newly matched rows change catalog pages even though no sync ran.
      if (ms && Number(ms.matched || 0) > 0) {
        noteProjectionChange(rec.scopeId);
        // New matches (box-set films, fixes) can complete a franchise.
        require('./sync.ts').refreshFranchiseProjection(rec);
      }
    });
    drainRuns++;
  } finally {
    draining = false;
  }
  return { drained: true, ms: Date.now() - startedAt };
}

let enriching = false;
let enrichRuns = 0;
function identityTitleOf(row) {
  const meta = row.match_meta && typeof row.match_meta === 'object' ? row.match_meta : null;
  return (meta && (meta.name || meta.title)) || row.name || '';
}
function identityYearOf(row) {
  const meta = row.match_meta && typeof row.match_meta === 'object' ? row.match_meta : null;
  if (!meta) return null;
  const y = meta.releaseInfo || (meta.released ? String(meta.released).slice(0, 4) : null);
  return y ? Number(y) || null : null;
}

// Resolve canonical identity + cross-provider ids + metadata + episodes for
// every matched entity, one entity at a time, entirely in the background. A
// series confirmed as anime is reclassified and the scope's identity version is
// bumped so catalog caches rebuild.
// "Your genres" fill (library/genres.ts): a gentle background pass that
// gives every matched title its TMDB genres. Off with LIBRARY_GENRES=off.
let genreTimer = null;
let genreFilling = false;
async function genresOnce() {
  if (genreFilling || String(process.env.LIBRARY_GENRES || '').toLowerCase() === 'off') return 0;
  genreFilling = true;
  let total = 0;
  try {
    const { fillForScope } = require('./genres.ts');
    const slice = rotateSlice([...registry.values()], genreCursor, GENRE_SCOPE_BUDGET);
    genreCursor = slice.cursor;
    for (const rec of slice.items) {
      if (rec.syncing) continue;
      total += await fillForScope(rec.scopeId, rec.tmdbApiKey).catch(() => 0);
    }
    if (total) console.log(`[Library] genres filled for ${total} titles`);
    return total;
  } finally {
    genreFilling = false;
  }
}

async function enrichOnce() {
  if (enriching) return { skipped: true };
  enriching = true;
  const startedAt = Date.now();
  try {
    // Recover any rows left 'resolving' by an earlier crash/restart. Single-
    // flight: no pass runs while this one is in progress.
    await store.resetStuckIdentities().catch(() => 0);
    const options = enrichOptions();
    // Rotating slice, same budget idea as drainOnce: 50 scopes per pass rather
    // than an UPDATE claim for every saved scope every 10-20 s.
    const slice = rotateSlice([...registry.values()], enrichCursor, ENRICH_SCOPE_BUDGET);
    enrichCursor = slice.cursor;
    await pLimit(slice.items, 2, async (rec) => {
      // Do not enrich a scope while its sync write pass is running: the two both
      // touch lib_items and used to contend into a query timeout.
      if (rec.syncing) return;
      const rows = await store.claimIdentityJobs(rec.scopeId, options.claimBatch).catch(() => []);
      if (!rows.length) return;
      const groups = new Map();
      for (const row of rows) {
        const mediaType = row.media_type || 'series';
        const entityKey = `${mediaType}:${row.tmdb_id}`;
        let g = groups.get(entityKey);
        if (!g) {
          g = { entityKey, mediaType, tmdbId: row.tmdb_id, imdbId: row.imdb_id || null, title: identityTitleOf(row), year: identityYearOf(row), itemIds: [] };
          groups.set(entityKey, g);
        }
        g.itemIds.push(row.id);
        if (!g.imdbId && row.imdb_id) g.imdbId = row.imdb_id;
      }
      // Process every claimed group: a claimed row must always reach a terminal
      // state, otherwise it can never be reclaimed.
      const list = [...groups.values()];
      let versionBumped = false;
      await pLimit(list, options.concurrency, async (g) => {
        let resolved;
        try {
          resolved = await resolveEntity({
            mediaType: g.mediaType, tmdbId: g.tmdbId, imdbId: g.imdbId,
            title: g.title, year: g.year,
            tvdbApiKey: rec.config && rec.config.tvdbApiKey ? rec.config.tvdbApiKey : '',
          });
        } catch (err) {
          resolved = { ids: {}, meta: {}, episodes: [], mediaType: g.mediaType, provider: null, status: 'failed', confidence: 0, error: String(err.message || err).slice(0, 300) };
        }
        try {
          await store.saveIdentity(g.entityKey, resolved);
          if (resolved.episodes && resolved.episodes.length) await store.replaceEpisodes(g.entityKey, resolved.episodes);
          const searchAlt = (resolved.meta?.altTitles || []).map((t) => normalizeTitle(t)).filter(Boolean).join(' ').slice(0, 2000);
          const itemStatus = resolved.status === 'failed' ? 'failed' : 'enriched';
          await store.linkItems(g.itemIds, { entityKey: g.entityKey, mediaType: resolved.mediaType || g.mediaType, searchAlt, status: itemStatus });
          if (resolved.mediaType && resolved.mediaType !== g.mediaType) versionBumped = true;
        } catch (err) {
          await store.markIdentityStatus(g.itemIds, 'failed', String(err.message || err).slice(0, 300)).catch(() => {});
        }
      });
      if (versionBumped) rec.identityVersion = await store.bumpIdentityVersion(rec.scopeId).catch(() => rec.identityVersion || 0);
      else if (rec.identityVersion == null) rec.identityVersion = await store.getIdentityVersion(rec.scopeId).catch(() => 0);
    });
    enrichRuns++;
  } finally {
    enriching = false;
  }
  return { enriched: true, ms: Date.now() - startedAt };
}

// Pure: timing restored for a persisted scope. lastProbeAt starts at the last
// sync so a scope that synced just before the restart is not probed again the
// moment the process comes back.
function resumeTiming(row) {
  const at = row && row.last_sync_at ? new Date(row.last_sync_at).getTime() : 0;
  const safe = Number.isFinite(at) ? at : 0;
  return { lastSyncAt: safe, lastProbeAt: safe };
}

async function resumePersisted() {
  const scopes = await store.listScopes();
  let restored = 0;
  for (const row of scopes) {
    const token = store.openScopeToken(row.config_token);
    if (!token) continue;
    try {
      const config = await resolveConfig(token);
      if (!config) continue;
      // Register only. The bounded worker syncs what is due, so a restart does
      // not start hundreds of provider scans (and catalog warms) at once.
      const rec = noteConfig(token, config, { resuming: true });
      if (rec) {
        const timing = resumeTiming(row);
        // A request that arrived during resume may already have started a
        // sync; do not overwrite its fresh timing with the stored row.
        if (!rec.syncing && !rec.lastSyncAt) {
          rec.lastSyncAt = timing.lastSyncAt;
          rec.lastProbeAt = timing.lastProbeAt;
        }
        rec.identityVersion = row.identity_version || 0;
        // A scope paused for a rejected key stays paused across restarts.
        try {
          const { isKeyRejection } = require('../providers/key-check.ts') as { isKeyRejection: (message: unknown) => boolean };
          if (row.last_status === 'error' && isKeyRejection(row.last_error)) {
            rec.authRejectedAt = row.last_error_at ? new Date(row.last_error_at).getTime() : Date.now();
          }
        } catch { /* not fatal */ }
        restored++;
      }
    } catch { /* skip unresolvable scope */ }
  }
  return restored;
}

let startRetryTimer = null;

async function start() {
  if (started) return isIndexed();
  if (!isIndexed()) {
    started = true;
    console.log(`[Library] Indexed engine off, using legacy path (LIBRARY_ENGINE=${mode()}, database=${db.enabled() ? 'on' : 'off'})`);
    return false;
  }
  const ok = await db.ensureSchema();
  if (!ok) {
    // A transient DB outage at boot (e.g. Postgres still starting) must not
    // permanently disable background sync/drain/enrich for the process
    // lifetime: leave `started` false and retry until the schema is ready.
    console.error('[Library] Indexed engine unavailable: schema could not be created, will retry');
    if (!startRetryTimer) {
      startRetryTimer = setTimeout(() => { startRetryTimer = null; start().catch(() => {}); }, 15000);
      startRetryTimer.unref?.();
    }
    return false;
  }
  started = true;
  const reset = await store.resetStuckMatches().catch(() => 0);
  const resetId = await store.resetStuckIdentities().catch(() => 0);
  const resetSplit = await store.requeueSplitMismatches().catch(() => 0);
  const resetRanges = await store.requeueReparsedSeasonRanges().catch(() => 0);
  const terminalized = await store.terminalizeExhaustedMatches().catch(() => 0);
  const restored = await resumePersisted().catch((err) => {
    console.warn('[Library] resume failed:', err.message);
    return 0;
  });
  console.log(`[Library] Indexed engine started: idleProbe=${intervalMs() / 1000}s, activeProbe=${activeProbeMs() / 1000}s, idleResync=${idleFullResyncMs() / 60000}m, drain=${drainIntervalMs() / 1000}s, enrich=${enrichIntervalMs() / 1000}s, syncConcurrency=${SYNC_CONCURRENCY}, resumed=${restored}${reset ? `, requeued=${reset}` : ''}${resetId ? `, requeuedIds=${resetId}` : ''}${resetSplit ? `, splitRepairs=${resetSplit}` : ''}${resetRanges ? `, seasonRangeRepairs=${resetRanges}` : ''}${terminalized ? `, terminalized=${terminalized}` : ''}`);
  // Ticks often; each tick only probes or syncs what is due (decideSync).
  workerTimer = setInterval(() => { runOnce().catch(() => {}); }, Math.min(intervalMs(), 15000));
  workerTimer.unref?.();
  drainTimer = setInterval(() => { drainOnce().catch(() => {}); }, drainIntervalMs());
  drainTimer.unref?.();
  enrichTimer = setInterval(() => { enrichOnce().catch(() => {}); }, enrichIntervalMs());
  enrichTimer.unref?.();
  genreTimer = setInterval(() => { genresOnce().catch(() => {}); }, 60_000);
  genreTimer.unref?.();
  setTimeout(() => { genresOnce().catch(() => {}); }, 30_000).unref?.();
  setTimeout(() => { runOnce().catch(() => {}); }, 2000).unref?.();
  setTimeout(() => { drainOnce().catch(() => {}); }, 5000).unref?.();
  setTimeout(() => { enrichOnce().catch(() => {}); }, 8000).unref?.();
  return true;
}

function stop() {
  if (startRetryTimer) { clearTimeout(startRetryTimer); startRetryTimer = null; }
  if (workerTimer) { clearInterval(workerTimer); workerTimer = null; }
  if (genreTimer) { clearInterval(genreTimer); genreTimer = null; }
  if (drainTimer) { clearInterval(drainTimer); drainTimer = null; }
  if (enrichTimer) { clearInterval(enrichTimer); enrichTimer = null; }
  started = false;
}

// ── Read facade ────────────────────────────────────────────────────────────

// Bounded first-load wait: when a scope has never been indexed, give the
// in-flight sync a short head start, then serve whatever local rows exist.
// Nuvio never waits on a full provider scan or a full TMDB match pass.
function firstWaitMs() {
  return Math.max(0, parseInt(process.env.LIBRARY_FIRST_WAIT_MS, 10) || 1500);
}

function catalogTtl() {
  return libraryCatalogTtl();
}

// No background poster rendering remains: poster providers resolve to
// direct URLs (custom/erdb/rpdb/betterposter/fanart).
function warmCatalogPosters() {}

// Coalesce identical concurrent catalog reads (a Nuvio burst on one page).
const catalogInFlight = new Map();

function catalogFingerprint({ userKey, type, sortBy, skip, libraryIdMode, provider, enhance, hideAnime = false, variant = null, filters = null, favourites = null }) {
  const raw = JSON.stringify({
    userKey, type, sortBy, skip, libraryIdMode, provider, enhance,
    ...(hideAnime ? { hideAnime: true } : {}),
    ...(filters ? { filters } : {}),
    ...(variant ? { variant } : {}),
    ...(favourites ? { favourites } : {}),
  });
  return require('crypto').createHash('sha1').update(raw).digest('hex');
}

// Result-cache key for one assembled catalog page. Keyed on the
// projection-change fingerprint (bumped only when library content actually
// changes) instead of lastSyncAt, plus the user, the identity version and the
// request fingerprint (sort/page/poster config). Two users never share a key.
function catalogResultKey(userKey, catalogFp, identityVersion, fingerprint) {
  return cache.makeKey('libcat', String(userKey), String(catalogFp || 0), String(identityVersion ?? 0), String(fingerprint));
}

// Mark a scope's projection changed: the next catalog read builds fresh pages.
// Called from runSync (content added/changed/removed) and drainOnce (newly
// matched rows). No-op for unknown scopes.
function projectionKey(scopeId) {
  const rec = registry.get(String(scopeId || ''));
  return rec ? Number(rec.catalogFp) || 0 : 0;
}

function noteProjectionChange(scopeId) {
  const rec = registry.get(scopeId);
  if (!rec) return null;
  rec.catalogFp = Date.now();
  return rec.catalogFp;
}

async function buildCatalog({ token, config, type, sortBy = 'data_adicao', skip = 0, libraryIdMode, lang = 'en-US', enhance = {}, provider = null, trace = null, variant = null, background = false }) {
  const userKey = providers.getUserKey(config);
  noteConfig(token, config);
  const rec = registry.get(userKey);
  // A user's catalog open is a useful freshness signal. Start a due provider
  // sync in the background, but keep serving the indexed snapshot immediately.
  // This makes newly-added TorBox files show up on the next visit instead of
  // waiting for the periodic timer, without adding a second concurrent scan.
  // A warm/background build is not a viewer: marking it active used to put
  // every warmed scope on the 30 s probe cadence for an hour after a restart.
  if (rec && !background) {
    rec.lastRequestAt = Date.now();
    if (rec.lastSyncAt && (Date.now() - (rec.lastProbeAt || rec.lastSyncAt)) >= requestSyncMinAgeMs()) {
      probeThenSync(rec, { warm: false }).catch(() => {});
    }
  }
  // `ready` is false until this scope has completed a sync. Callers use this
  // only for warm-up diagnostics; indexed reads remain bounded while the
  // background sync populates a new scope.
  const ready = !!rec?.lastSyncAt;
  // Content filters (5.9.7): "Hide anime" plus the setup's excluded categories
  // and adult content. Anime the filename gave away already lives in the Anime
  // row; hideAnime also drops titles TMDB identifies as anime from My Movies /
  // My Series (Your Name., Totoro). Everything is part of the cache key, so a
  // switch takes effect on the next request.
  const contentFilters = require('../catalog/content-filters.ts');
  const filterState = contentFilters.normalizeContentFilters(config);
  const hideAnime = filterState.hideAnime && type !== 'anime';
  const filterKind = type === 'movie' ? 'movies' : 'series';
  // Genre rows also key on the genre fill's progress, so a page cached while
  // the first fill ran is rebuilt as genres arrive.
  const genreRow = typeof variant === 'string' && variant.startsWith('g-');
  // New Releases also keys on the day (the 12-month window moves) and the
  // fill's progress (dates arrive with it).
  const newRow = variant === 'new' && type !== 'anime';
  // Hub shelves (Recently Added, Top Rated, Short or Long, Family Friendly,
  // World Cinema and By Decade tabs) key on the fill's progress, Recently
  // Added on the day too (its 30-day window moves).
  const shelves = require('./hub-shelves.ts');
  const shelfRow = type !== 'anime' && shelves.isShelfVariant(variant);
  const fingerprint = catalogFingerprint({
    userKey, type, sortBy, skip, libraryIdMode, provider, enhance, hideAnime,
    filters: filterState.hideAdult || filterState.excludeCategories.length ? filterState : null,
    variant: genreRow ? `${variant}@${require('./genres.ts').genreVersion()}`
      : newRow ? `new@${require('./new-releases.ts').newReleasesKey()}`
        : shelfRow ? `${variant}@${shelves.shelfKey(variant)}`
          : variant,
  });
  // Result cache keyed on the projection fingerprint, so a completed sync that
  // changed nothing keeps serving cached pages, and stale pages expire on
  // their own TTL. A content change (or identity-version bump) naturally
  // produces a fresh key.
  const resultKey = catalogResultKey(userKey, rec?.catalogFp || 0, rec?.identityVersion ?? 0, fingerprint);
  const cachedMetas = await cache.get(resultKey).catch(() => null);
  if (Array.isArray(cachedMetas)) {
    metrics.request('catalogIndexed');
    warmCatalogPosters(config, cachedMetas);
    return { metas: cachedMetas, syncing: !!rec?.syncing, indexed: true, cached: true, ready };
  }

  let pending = catalogInFlight.get(fingerprint);
  if (!pending) {
    pending = (async () => {
      const time = async (name, fn) => {
        try {
          const { timeSpan } = require('../middleware/perf-timing.ts');
          return await timeSpan(trace, name, fn);
        } catch { return fn(); }
      };
      let rows = await time('catalog:rows', () => store.catalogRows(userKey, type, provider));
      if (!rows.length) {
        // Only a scope that has never completed a sync waits for one. Once it
        // has, an empty type (e.g. no anime in the library) returns instantly
        // instead of paying the first-load wait on every request.
        if (rec && !rec.lastSyncAt) {
          runSync(rec).catch(() => {});
          const wait = firstWaitMs();
          if (wait > 0) {
            await Promise.race([rec.syncing || Promise.resolve(), sleep(wait)]);
            rows = await store.catalogRows(userKey, type, provider);
          }
        }
        if (!rows.length) {
          metrics.request('catalogFallback');
          return { metas: [], syncing: !!rec?.syncing, indexed: true, ready };
        }
      }
      // Before paging, so every page stays full and in order. The same helper
      // backs the Jellyfin plan, so both surfaces hide the same titles.
      // `hideAnime` here already excludes the Anime catalogue itself, where
      // hiding anime would empty the row the user asked for.
      rows = await catalog.filterRows(rows, { ...filterState, hideAnime }, filterKind);
      // 4K / HDR rows: titles with at least one release of that quality. All
      // releases of a kept title stay, so its page and streams match My Movies.
      let rank = null;
      if (genreRow) {
        // "Your genres" rows: titles whose TMDB genres include this one.
        const ids = await require('./genres.ts').tmdbIdsWithGenre(type === 'movie' ? 'movies' : 'series', variant.slice(2));
        rows = rows.filter((row) => ids.has(Number(row.tmdb_id)));
      } else if (newRow) {
        // New Releases: released / last aired in the last 12 months, newest
        // first. Titles without a stored date are left out.
        rank = await require('./new-releases.ts').recentReleaseDates(filterKind);
        rows = rows.filter((row) => rank.has(Number(row.tmdb_id)));
      } else if (shelfRow) {
        // Hub shelves (library/hub-shelves.ts). Titles without the fact are
        // left out; Recently Added and Top Rated bring their own order.
        ({ rows, rank } = await shelves.applyShelf(variant, filterKind, rows));
      } else if (variant) {
        const { matchesVariant } = require('./quality-filter.ts');
        const keep = new Set(rows.filter((row) => matchesVariant(row, variant)).map((row) => String(row.tmdb_id || row.entity_key)));
        rows = rows.filter((row) => keep.has(String(row.tmdb_id || row.entity_key)));
      }
      const metas = await time('catalog:assemble', () => catalog.buildFromRows(rows, {
        userKey, sortBy, skip, limit: 50, type, libraryIdMode,
        tmdbApiKey: config.tmdbApiKey, lang, enhance, trace, rank,
      }));
      await cache.set(resultKey, metas, catalogTtl()).catch(() => {});
      metrics.request('catalogIndexed');
      warmCatalogPosters(config, metas);
      return { metas, syncing: !!rec?.syncing, indexed: true, ready };
    })().finally(() => catalogInFlight.delete(fingerprint));
    catalogInFlight.set(fingerprint, pending);
  }
  return pending;
}

// The Favourites rows (the Hub's Favourites folder, and the personal rows a
// setup can pick as Home rows): this setup's own list, served as library rows.
// Every title comes from their library, so metas, streams and watch progress
// match My Movies / My Shows, a title whose file is gone drops out on its own,
// and a favourite of a show shows whatever episodes they hold.
//
// Order: the setup's own library sort, narrowed to the picks (the folder reads
// like their library, not like a separate list).
async function buildFavouritesCatalog({ token, config, type, sortBy = 'data_adicao', skip = 0, libraryIdMode, lang = 'en-US', enhance = {}, provider = null, trace = null }) {
  const userKey = providers.getUserKey(config);
  noteConfig(token, config);
  const rec = registry.get(userKey);
  if (rec) rec.lastRequestAt = Date.now();
  const ready = !!rec?.lastSyncAt;
  const contentFilters = require('../catalog/content-filters.ts');
  const filterState = contentFilters.normalizeContentFilters(config);
  const favourites = require('../setup/favourites-store.ts');
  const runtime = require('../setup/runtime.ts');
  const uuid = config.__configScope?.type === 'config' ? config.__configScope.uuid : null;
  let favouriteIds = new Set();
  let favouriteVersion = '0:0';
  if (uuid && isIndexed()) {
    try {
      // getSetupStore also runs the setup migrations, so the table exists.
      await runtime.getSetupStore();
      const pool = runtime.getSetupPool();
      if (pool) {
        const set = await favourites.setForCatalog(pool, uuid);
        favouriteIds = type === 'movie' ? set.movie : set.series;
        favouriteVersion = set.version;
      }
    } catch (err) {
      console.warn(`[favourites] list failed: ${err.message}`);
      return { metas: [], syncing: !!rec?.syncing, indexed: true, cached: false, ready };
    }
  }
  // Nothing starred: an empty row, never a library read.
  if (!favouriteIds.size) return { metas: [], syncing: !!rec?.syncing, indexed: true, cached: false, ready };
  const filterKind = type === 'movie' ? 'movies' : 'series';
  const fingerprint = catalogFingerprint({
    userKey, type, sortBy, skip, libraryIdMode, provider, enhance,
    filters: filterState.hideAdult || filterState.excludeCategories.length ? filterState : null,
    favourites: favouriteVersion,
  });
  const resultKey = catalogResultKey(userKey, rec?.catalogFp || 0, rec?.identityVersion ?? 0, fingerprint);
  const cachedMetas = await cache.get(resultKey).catch(() => null);
  if (Array.isArray(cachedMetas)) {
    metrics.request('catalogIndexed');
    return { metas: cachedMetas, syncing: !!rec?.syncing, indexed: true, cached: true, ready };
  }
  let pending = catalogInFlight.get(fingerprint);
  if (!pending) {
    pending = (async () => {
      let rows = await store.catalogRows(userKey, type, provider);
      rows = rows.filter((row) => favouriteIds.has(Number(row.tmdb_id)));
      // The same content filters the library rows get (Hide anime, categories,
      // adult) so favourites never show something the library hides.
      rows = await catalog.filterRows(rows, { ...filterState, hideAnime: filterState.hideAnime }, filterKind);
      const metas = await catalog.buildFromRows(rows, {
        userKey, sortBy, skip, limit: 50, type, libraryIdMode,
        tmdbApiKey: config.tmdbApiKey, lang, enhance, trace,
      });
      await cache.set(resultKey, metas, catalogTtl()).catch(() => {});
      metrics.request('catalogIndexed');
      warmCatalogPosters(config, metas);
      return { metas, syncing: !!rec?.syncing, indexed: true, cached: false, ready };
    })().finally(() => catalogInFlight.delete(fingerprint));
    catalogInFlight.set(fingerprint, pending);
  }
  return pending;
}

async function search({ token, config, type, query, limit = 50, libraryIdMode, lang = 'en-US', enhance = {}, provider = null }) {
  const userKey = providers.getUserKey(config);
  noteConfig(token, config);
  // Lazy require: routes/shared pulls the addon router chain; engine is
  // required by it in turn, so a top-level import would cycle.
  let enhanceFingerprint = '';
  try { enhanceFingerprint = require('../routes/shared.ts').posterFp(config); } catch { /* unkeyed search */ }
  const rows = await librarySearch.searchLibrary({
    scopeId: userKey, provider, type, query, limit, libraryIdMode,
    tmdbApiKey: config.tmdbApiKey, lang, enhance, userKey, enhanceFingerprint,
  });
  // Content filters (5.9.7): the same exclusions the catalogue rows get.
  const contentFilters = require('../catalog/content-filters.ts');
  const filterState = contentFilters.normalizeContentFilters(config);
  if (!filterState.hideAdult && !filterState.excludeCategories.length) return rows;
  const kind = type === 'movie' ? 'movies' : 'series';
  const excluded = new Set();
  const genres = require('./genres.ts');
  if (filterState.excludeCategories.length) {
    for (const id of await genres.idsMatchingRules(kind, contentFilters.libraryRules(filterState, kind))) excluded.add(id);
  }
  if (filterState.hideAdult) {
    for (const id of await genres.adultTmdbIds(kind)) excluded.add(id);
  }
  if (!excluded.size) return rows;
  return rows.filter((row: { tmdbId?: number }) => !excluded.has(Number(row?.tmdbId)));
}

// Populate the in-process owned-episode index from persisted rows so a meta or
// stream request for an owned title is answered without a provider scan.
async function hydrateOwnedIndex({ userKey, tmdbId }) {
  if (!isIndexed() || !userKey || !tmdbId) return 0;
  const rows = await store.tmdbItems(userKey, tmdbId).catch(() => []);
  if (!rows.length) return 0;
  const metas = rows.map((r) => catalog.rowToMeta(r)).filter(Boolean);
  builder.populateTmdbIndexFromMetas(metas, userKey);
  return metas.length;
}

async function status() {
  const queue = await store.aggregateQueueStats().catch(() => null);
  return {
    enabled: isIndexed(),
    mode: mode(),
    database: { enabled: db.enabled(), pool: db.poolStats(), queue },
    worker: {
      running: workerRunning,
      started,
      intervalMs: intervalMs(),
      requestSyncMinAgeMs: requestSyncMinAgeMs(),
      drainIntervalMs: drainIntervalMs(),
      enrichIntervalMs: enrichIntervalMs(),
      drainRuns,
      enrichRuns,
      lastRunAt,
      lastRunMs,
      scopes: registry.size,
    },
    identityProviders: identityProviders.status(),
    metrics: metrics.snapshot(),
  };
}

// Cheap liveness for the public status page: no queries, so a busy database
// (the first sync after a deploy) can never make the engine look broken.
function health() {
  return { enabled: isIndexed(), started };
}

// The getScope() columns the status endpoint may show (everything except
// config_token, the sealed install link).
const SCOPE_STATUS_FIELDS = [
  'scope_id', 'provider', 'last_sync_at', 'last_sync_ms', 'last_status', 'last_error',
  'item_count', 'matched_count', 'pending_count', 'removed_count',
  'last_added', 'last_changed', 'last_removed', 'last_unchanged', 'identity_version',
  'last_success_at', 'last_error_at', 'consecutive_errors', 'failed_count', 'retryable_count',
  'oldest_pending_at', 'oldest_retry_at',
];

async function scopeStatus(scopeId) {
  const row = await store.getScope(scopeId).catch(() => null);
  const rec = registry.get(scopeId);
  const identities = await store.identityCounts(scopeId).catch(() => null);
  const coverage = await store.identityCoverage(scopeId).catch(() => null);
  const mediaTypes = await store.mediaTypeCounts(scopeId).catch(() => null);
  // Allowlist, never a spread of the row: a spread is what once echoed the
  // remembered install link (config_token) back to the browser (audit B3,
  // B21). A new lib_scopes column stays private until it is listed here.
  const safe = {};
  if (row) for (const field of SCOPE_STATUS_FIELDS) safe[field] = row[field];
  return { ...safe, syncing: !!rec?.syncing, registered: !!rec, identities, coverage, mediaTypes };
}

async function triggerSync(token, config) {
  noteConfig(token, config);
  const userKey = providers.getUserKey(config);
  const rec = registry.get(userKey);
  if (!rec) return null;
  rec.force = true;
  await runSync(rec);
  return scopeStatus(userKey);
}

async function retryFailed(token, config, itemId = null) {
  if (!isIndexed() || !config) return { enabled: false, requeued: 0 };
  const rec = noteConfig(token, config);
  if (!rec) return { enabled: true, requeued: 0 };
  const requeued = await store.requeueFailedMatches(rec.scopeId, itemId);
  if (requeued) setTimeout(() => drainOnce().catch(() => {}), 0).unref?.();
  return { enabled: true, requeued };
}

async function failedMatches(scopeId, limit = 500) {
  if (!isIndexed()) return [];
  return store.failedMatchRows(scopeId, limit);
}

export interface EngineApi {
  isIndexed: any;
  mode: any;
  noteConfig: any;
  resumeTiming: any;
  start: any;
  stop: any;
  runOnce: any;
  drainOnce: any;
  enrichOnce: any;
  buildCatalog: any;
  search: any;
  hydrateOwnedIndex: any;
  noteProjectionChange: any;
  projectionKey: any;
  catalogResultKey: any;
  status: any;
  health: any;
  scopeStatus: any;
  triggerSync: any;
  retryFailed: any;
  failedMatches: any;
}

module.exports = {
  isIndexed,
  mode,
  noteConfig,
  resumeTiming,
  start,
  stop,
  runOnce,
  drainOnce,
  enrichOnce,
  buildCatalog,
  buildFavouritesCatalog,
  search,
  hydrateOwnedIndex,
  noteProjectionChange,
  projectionKey,
  catalogResultKey,
  status,
  health,
  scopeStatus,
  triggerSync,
  retryFailed,
  failedMatches,
  _registry: registry,
} satisfies EngineApi;
