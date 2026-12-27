// @ts-nocheck
// ── Discovery (tt:) builders ────────────────────────────────────────────────
// Everything that routes through plain IMDb (tt:) ids so external stream
// addons (Torrentio, Comet, Meteor, MediaFusion) can answer: the Trending /
// Popular catalogues and any future IMDB-routed rows. Owned / library rows
// (torbox:tmdbId) stay in catalog/builder.ts.
//
// The discovery namespace:
//   • catalog rows carry tt: ids
//   • metas are rich (trailers, clickable cast, networks) with tt: episode ids
//   • streams = owned-copy-first bridge, then external addon streams

const axios = require('axios');
const cache = require('../runtime/cache.ts');
const { matchVersion } = require('../matching/resolve.ts');
const providers = require('../providers/index.ts');
const { getMetadata, getTrending, getPopular, imdbToTmdbCached } = require('../media/tmdb.ts');
const { buildStreams, reformatExternalStream, enhanceMeta, buildErdbUrl, erdbProxyUrl, buildRpdbUrl, buildBetterPosterUrl, getFanartArt, applyStreamNotices } = require('./builder.ts');
const { fetchExternalStreams, startExternalStreams, compareExternalProviderPriority } = require('../streams/streamAddons.ts');
const { parseStreamCacheInfo } = require('../streams/cache-info.ts');
const { normalizeImdbId } = require('../media/identity.ts');
const { matchCustomStreams } = require('../media/custom-streams.ts');

// A slow TMDB title lookup must not become the slowest part of the stream
// response: the native sources that need it share the same budget as the rest
// of the fan-out. Never rejects; a timeout leaves the metadata unknown.
function withDeadline<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  const budget = Number(ms);
  if (!Number.isFinite(budget) || budget <= 0) return promise;
  return new Promise<T>((resolve) => {
    let done = false;
    const finish = (value: T) => { if (!done) { done = true; resolve(value); } };
    const timer = setTimeout(() => finish(fallback), budget);
    if (typeof timer.unref === 'function') timer.unref();
    promise.then((value) => { clearTimeout(timer); finish(value); }, () => { clearTimeout(timer); finish(fallback); });
  });
}

const TTL_CATALOG = parseInt(process.env.CACHE_TTL_CATALOG) || 3600;
const TTL_STREAM  = parseInt(process.env.CACHE_TTL_STREAM)  || 600;

// Pages of TMDB results per Trending/Popular row (20 titles per page).
// More pages = longer first fetch (each title needs one external_ids call),
// then cached 24h. 3 pages ≈ 60 titles per row.
const DISCOVERY_PAGES = 3;

// Hard cap on streams returned for a discovery (tt:) title. External addons can
// return 800+ near-identical results (measured 901 streams / 1.09 MB for one
// movie), which is slow for TV clients to download and render. Owned copies are
// always kept; the cap only trims the external tail.
const MAX_DISCOVERY_STREAMS = Math.max(50, parseInt(process.env.MAX_DISCOVERY_STREAMS, 10) || 300);

// How long extra sources get after the owned copy is ready when a setup turns
// on "Return as soon as your cloud copy is ready" (issue #25). Everything that
// answered inside this window still ships; the rest keeps scraping for the
// cache but no longer holds the player.
const OWNED_EARLY_GRACE_MS = Math.max(0, Math.min(3000, parseInt(process.env.STREAM_OWNED_GRACE_MS ?? '', 10) || 900));

// Cache key fingerprints: the one shared SHA-256 helper, never a local copy.
const { hashShort } = require('../runtime/cache-fingerprint.ts');

// Apply the user's configured poster providers to a discovery catalog row set.
// Rows carry plain tt: ids (= IMDb id) plus tmdbId. Precedence MUST mirror
// enhanceMeta: custom > erdb > rpdb > betterposter > fanart.
async function enhanceDiscoveryMetas(metas, enhance = {}) {
  if (!Array.isArray(metas) || metas.length === 0) return metas;
  const { erdbToken, rpdbKey, fanartKey, posterProvider, customPosterTemplate } = enhance;
  if (!erdbToken && !rpdbKey && fanartKey === undefined && !['betterposter', 'custom'].includes(posterProvider)) return metas;
  return Promise.all(metas.map(async (m) => {
    if (!m || typeof m !== 'object') return m;
    const imdbId = normalizeImdbId(m.id);
    const type = m.type === 'movie' ? 'movie' : 'tv';
    if (posterProvider === 'custom') return require('../media/poster-template.ts').apply({ ...m, imdbId }, customPosterTemplate);
    if (erdbToken && imdbId) return { ...m, poster: erdbProxyUrl(enhance, 'poster', imdbId) || m.poster };
    if (rpdbKey && imdbId) return { ...m, poster: buildRpdbUrl(rpdbKey, 'imdb', 'poster-default', imdbId) };
    if (posterProvider === 'betterposter' && imdbId) return { ...m, poster: buildBetterPosterUrl(imdbId, m.type), posterShape: 'poster' };
    if (fanartKey && m.tmdbId) {
      const art = await getFanartArt(fanartKey, m.tmdbId, type).catch(() => null);
      if (art && art.poster) return { ...m, poster: art.poster };
    }
    return m;
  }));
}

// Trending / Popular catalog rows (tt: ids). Cached per language + poster
// fingerprint (so changing the poster provider refreshes the grid). The rows
// are pure TMDB data, identical for every user with the same poster config, so
// the cache is deliberately shared across users (no userKey in the key).
async function buildDiscoveryCatalog({ tmdbApiKey, kind, apiType, lang, userKey, skip = 0, search = '', enhance = {}, posterFp = '', hideAnime = false, filters = null }) {
  // v2: poster precedence fixed; old entries under the previous key are
  // ignored rather than served.
  // v4 (5.9.7): rows carry genre ids and the adult flag for content filters.
  const discCacheKey = cache.makeKey('cat', 'discovery4', kind, apiType, lang, posterFp);
  let metas = await cache.get(discCacheKey);
  if (!Array.isArray(metas)) {
    metas = kind === 'trending'
      ? await getTrending(tmdbApiKey, apiType, lang, 'week', DISCOVERY_PAGES)
      : await getPopular(tmdbApiKey, apiType, lang, DISCOVERY_PAGES);
    metas = await enhanceDiscoveryMetas(metas, enhance);
    await cache.set(discCacheKey, metas, TTL_CATALOG);
  }
  // Shared cache, per-user choice: the setup's content filters apply here,
  // before paging, and the internal tags are stripped for everyone.
  const contentFilters = require('./content-filters.ts');
  const state = filters || contentFilters.normalizeContentFilters({ hideAnime: hideAnime === true });
  metas = metas
    .filter((m) => !(m && contentFilters.metaExcluded(m, state, apiType === 'movie' ? 'movie' : 'tv')))
    .map((m) => {
      if (!m) return m;
      if (!('_anime' in m) && !('_genres' in m) && !('_adult' in m) && !('_cert' in m)) return m;
      const { _anime, _genres, _adult, _cert, ...rest } = m;
      return rest;
    });
  if (search) metas = metas.filter(m => (m.name || '').toLowerCase().includes(search.toLowerCase()));
  return metas.slice(skip, skip + 50);
}

// Proxy the TMDB metadata addon (mrcanelas/tmdb-addon, hosted at tmdb.elfhosted.com)
// for all tt: metas. It provides:
// app_extras.cast with actor photos, full credits, trailers and tt:-based
// episode ids, plus imdb_id for scrobbling. Its default manifest is public, so
// no per-user key is needed. Cached raw (shared across users) for 24h; the
// app.ts meta route re-caches per user with their poster providers layered on
// top. Falls back to the TMDB-built meta if the addon is unreachable.
const TMDB_ADDON_BASE = 'https://tmdb.elfhosted.com';
const TMDB_ADDON_TTL  = 24 * 60 * 60;
const TMDB_ADDON_LKG_TTL = 7 * 24 * 60 * 60;
const tmdbAddonHealth = { failures: 0, retryAfter: 0 };

async function getTmdbAddonMeta(type, tmdbId) {
  if (!tmdbId) return null;
  const cacheKey = cache.makeKey('meta', 'tmdbaddon', type, tmdbId);
  const lastGoodKey = cache.makeKey('meta', 'tmdbaddon-lkg', type, tmdbId);
  const hit = await cache.get(cacheKey);
  if (hit) return hit;
  const lastGood = await cache.get(lastGoodKey);
  if (tmdbAddonHealth.retryAfter > Date.now()) return lastGood || null;
  const stremioType = type === 'movie' ? 'movie' : 'series';
  try {
    const res = await axios.get(`${TMDB_ADDON_BASE}/meta/${stremioType}/tmdb%3A${tmdbId}.json`, { timeout: 5000 });
    const meta = res.data && res.data.meta;
    if (!meta || !meta.id) return lastGood || null;
    tmdbAddonHealth.failures = 0;
    tmdbAddonHealth.retryAfter = 0;
    await Promise.all([
      cache.set(cacheKey, meta, TMDB_ADDON_TTL),
      cache.set(lastGoodKey, meta, TMDB_ADDON_LKG_TTL),
    ]);
    return meta;
  } catch (err) {
    tmdbAddonHealth.failures += 1;
    if (tmdbAddonHealth.failures >= 3) tmdbAddonHealth.retryAfter = Date.now() + 2 * 60 * 1000;
    console.error(`[TmdbAddon] meta fetch failed for tmdb:${tmdbId}:`, err.message);
    return lastGood || null;
  }
}

// Rich discovery meta for a tt: id. Served from the TMDB metadata addon, with the response
// id rewritten back to tt: so external stream addons and scrobbling keep
// working. The user's poster/rating providers are layered on top. TMDB build
// is only the fallback when the addon is down.
async function buildDiscoveryMeta({ tmdbApiKey, tmdbId, type, lang, enhance = {}, imdbId }) {
  let meta = await getTmdbAddonMeta(type, tmdbId);
  if (!meta) {
    meta = await getMetadata(tmdbApiKey, tmdbId, type, lang, { discovery: true });
  }
  if (!meta) return meta;
  if (imdbId) meta.id = imdbId;
  meta.imdbId = imdbId || meta.imdbId;
  if (!meta.tmdbId) meta.tmdbId = tmdbId;
  if (meta.poster && !meta.posterShape) meta.posterShape = 'poster';
  await enhanceMeta(meta, enhance);
  return meta;
}

// ── Streams 2.0 (discovery only) ──────────────────────────────────────────
// Filters tame the external addon noise; dedup collapses identical files
// (owned copy preferred); sort reorders the final list. Config comes from the
// user's settings: config.streamFilters ({ minQuality, maxQuality, minSizeGB,
// cachedOnly, excludeQualities }) and config.streamSort ('', 'cached-quality',
// 'quality', 'size', 'cached-size').

const QUALITY_ORDER = { '4k': 5, '1440p': 4, '1080p': 3, '720p': 2, '576p': 1, '480p': 1, '360p': 0, '240p': 0 };

function streamQuality(name = '') {
  const u = String(name || '').toUpperCase();
  if (/\b(2160P|4K|UHD)\b/.test(u)) return '4K';
  if (/\b1440P\b/.test(u)) return '1440p';
  if (/\b1080P\b/.test(u)) return '1080p';
  if (/\b720P\b/.test(u)) return '720p';
  if (/\b576P\b/.test(u)) return '576p';
  if (/\b480P\b/.test(u)) return '480p';
  // The Setup filter chips offer 360p and 240p too: if they cannot be read
  // here, choosing them can never match anything (found by the issue #38
  // regression suite).
  if (/\b360P\b/.test(u)) return '360p';
  if (/\b240P\b/.test(u)) return '240p';
  return '';
}

// CAM / TS / screener family: the low-quality releases users exclude.
function streamQualityType(name = '') {
  const u = String(name || '').toUpperCase();
  if (/\b(CAM|CAMRIP|HDCAM|TELECINE|TELESYNC|TS|HDTS)\b/.test(u)) return 'CAM';
  if (/\b(SCREENER|DVDSCR|WEBSCR|R5|R6)\b/.test(u)) return 'SCR';
  return '';
}

// The Setup quality/source chips use their own vocabulary. `streamQualityType`
// above only names the CAM/SCR family for exclusions, so matching the chips
// against it dropped every normal WEB-DL or BluRay file. Detect the chip values
// from the filename instead (REMUX before BluRay, WEB-DL before WEBRip).
function detectSourceTags(name = '') {
  const u = String(name || '').toUpperCase();
  const tags = [];
  if (/\b(BLURAY\s*REMUX|BRREMUX|REMUX)\b/.test(u)) tags.push('BluRay REMUX');
  if (/\b(BLURAY|BLU-RAY|BDRIP|BDREMUX|REMUX)\b/.test(u)) tags.push('BluRay');
  if (/\b(WEB-?DL|WEB DL)\b/.test(u)) tags.push('WEB-DL');
  if (/\bWEBRIP\b/.test(u)) tags.push('WEBRip');
  if (/\bHDRIP\b/.test(u)) tags.push('HDRip');
  if (/\bDVDRIP\b/.test(u)) tags.push('DVDRip');
  if (/\bHDTV\b/.test(u)) tags.push('HDTV');
  if (/\b(CAM|CAMRIP|HDCAM|TELECINE|TELESYNC|HDTS)\b/.test(u)) tags.push('CAM');
  if (/\bTS\b/.test(u) && !/\b(HDTS|TELESYNC)\b/.test(u)) tags.push('TS');
  if (/\bTC\b/.test(u)) tags.push('TC');
  return tags;
}

function streamFilename(stream) {
  // Community addons differ: Torrentio/Comet often put the release in the
  // first line of `title` and leave behaviorHints.filename empty, while the
  // `name` is just the addon label ("Torrentio\n4K"). Falling back to the
  // label made every saved quality/source/codec/HDR/audio filter drop real
  // external rows, leaving only the cloud copy (issue #38).
  const hinted = stream && stream.behaviorHints && stream.behaviorHints.filename;
  if (hinted) return hinted;
  // Only external rows: an owned row's title may be a display description,
  // not a release name. Owned rows already carry their filename hint.
  const title = stream && stream._owned !== true && typeof stream.title === 'string'
    ? stream.title.split('\n')[0].trim() : '';
  if (title) return title;
  return (stream && stream.name) || '';
}

// Community addons (Torrentio, Comet, the AIOStreams family) put the file size
// in their title line ("💾 18.45 GB") and leave behaviorHints.videoSize empty.
// Without reading it, the Min/Max size chips silently did nothing for those
// rows and the size sort had nothing to sort by.
const SIZE_TEXT = /(?:💾|💽|📦)\s*([\d]+(?:[.,]\d+)?)\s*(B|KB|MB|GB|TB|KIB|MIB|GIB|TIB)\b/i;
const SIZE_UNITS = { b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3, tb: 1024 ** 4, kib: 1024, mib: 1024 ** 2, gib: 1024 ** 3, tib: 1024 ** 4 };

function parseSizeText(text) {
  const match = SIZE_TEXT.exec(String(text || ''));
  if (!match) return 0;
  const value = Number(String(match[1]).replace(',', '.'));
  const unit = SIZE_UNITS[String(match[2]).toLowerCase()];
  return Number.isFinite(value) && value > 0 && unit ? value * unit : 0;
}

function streamSize(stream) {
  const direct = Number(stream && (stream.size || (stream.behaviorHints && stream.behaviorHints.videoSize))) || 0;
  if (direct > 0) return direct;
  if (!stream) return 0;
  return parseSizeText(stream.title) || parseSizeText(stream.description);
}

// Cache state comes from the same parser the formatter uses: explicit
// behaviorHints.service/cached fields first, then the addon's own name-line
// markers (Torrentio/Comet/MediaFusion/Meteor/AIOStreams). Unknown -> null.
function streamIsCached(stream) {
  return parseStreamCacheInfo(stream).cached;
}

// Normalize resolution labels: "4K" ↔ "2160p", "2K" ↔ "1440p"
const RES_ALIASES = { '4k': '2160p', '2160p': '2160p', '1440p': '1440p', '2k': '1440p', '1080p': '1080p', 'fhd': '1080p', '720p': '720p', 'hd': '720p', '480p': '480p', 'sd': '480p', '360p': '360p', '240p': '240p' };
function normalizeRes(label) { return RES_ALIASES[String(label).toLowerCase().trim()] || ''; }

// Include sets use the exact chip vocabulary from the Setup filters. An empty
// set means "all included"; a row whose tag cannot be detected is dropped only
// when the person actually picked a narrower set.
// Include sets say "only these values". They must never drop a row whose value
// could not be read from the release name: most indexer names omit the codec,
// audio or source tag, and the 6.3 include gate treated "no tag" as "not
// allowed", so a saved Codecs/HDR/Audio choice erased every external result and
// left only the cloud copy (issue #38). A detected value is still enforced.
function matchesInclude(include, detected) {
  if (!Array.isArray(include) || include.length === 0) return true;
  if (!Array.isArray(detected) || detected.length === 0) return true;
  const keys = new Set(detected.map((value) => String(value).toLowerCase()));
  return include.some((value) => keys.has(String(value).toLowerCase()));
}

// Scene names write the codec every way: HEVC / H265 / x265, H.264 / H 264 /
// x264. The first release-name reader only knew the unseparated forms, so a
// perfectly normal "H 264" row was "unknown" (issue #38).
function detectCodecs(fname) {
  const out = [];
  if (/\b(AV1)\b/i.test(fname)) out.push('AV1');
  if (/\b(HEVC|H[ ._-]?265|X[ ._-]?265)\b/i.test(fname)) out.push('HEVC');
  if (/\b(AVC1?|H[ ._-]?264|X[ ._-]?264)\b/i.test(fname)) out.push('AVC');
  if (/\b(XVID|DIVX)\b/i.test(fname)) out.push('XviD');
  return out;
}

// SDR is the default format, not a marker: a release with no HDR tag IS SDR.
// Before this, picking the "SDR" chip (which is always part of the full set)
// made every ordinary 1080p episode invisible (issue #38).
function detectHdr(fname) {
  const name = String(fname || '');
  const out = [];
  if (/\b(DV|DOVI|DOLBY[ ._-]?VISION)\b/i.test(name)) out.push('Dolby Vision');
  if (/HDR10(\+|PLUS)/i.test(name)) out.push('HDR10+');
  else if (/\bHDR10\b/i.test(name)) out.push('HDR10');
  else if (/\bHDR\b/i.test(name)) out.push('HDR');
  if (out.length === 0 && /\bHLG\b/i.test(name)) out.push('HDR');
  if (out.length === 0) out.push('SDR');
  return out;
}

function detectAudio(fname) {
  const name = String(fname || '');
  const out = [];
  const patterns = [
    ['TrueHD Atmos', /\bTRUEHD[ ._-]?ATMOS\b/i], ['TrueHD', /\bTRUEHD\b/i],
    ['DTS-HD MA', /\bDTS[ ._-]?HD[ ._-]?MA\b/i], ['DTS-HD', /\bDTS[ ._-]?HD\b/i], ['DTS', /\bDTS\b/i],
    ['Atmos', /\bATMOS\b/i],
    // DDP5.1 / DDP5 1 / DD+5.1 / EAC3 5.1 are all the DD+ 5.1 chip; DD5.1 and
    // AC3 5.1 are plain DD 5.1.
    ['DD+ 5.1', /\b(DD\+|DDP|EAC3|E-?AC-?3|EC3)[ ._-]?5[ .]?1\b/i],
    ['DD 5.1', /\b(DD|AC3)[ ._-]?5[ .]?1\b/i],
    ['AAC', /\bAAC\b/i], ['FLAC', /\bFLAC\b/i],
  ];
  for (const [label, pattern] of patterns) if (pattern.test(name) && !out.includes(label)) out.push(label);
  return out;
}

// Spoken-audio languages positively tagged in a release name (issue #40).
// Russian voice-over tags (MVO/DVO/AVO/RUS) are the concrete case behind the
// request. Unknown/untagged rows return [] and are never dropped by an
// exclusion, mirroring the other include filters (issue #38).
const AUDIO_LANGUAGE_PATTERNS = [
  ['Russian', /\bRUSSIAN\b|\bRUS\b|\b(?:\d+\s*[xх]\s*)?(?:MVO|DVO|AVO)\b/i],
  ['Ukrainian', /\bUKRAINIAN\b|\bUKR\b|\bUVO\b/i],
  ['English', /\bENGLISH\b|\bENG\b/i],
  ['Spanish', /\bSPANISH\b|\bESP\b|\bCASTELLANO\b|\bLATINO\b/i],
  ['French', /\bFRENCH\b|\bFRA\b|\bFRE\b/i],
  ['German', /\bGERMAN\b|\bGER\b|\bDEU\b/i],
  ['Italian', /\bITALIAN\b|\bITA\b/i],
  ['Portuguese', /\bPORTUGUESE\b|\bPOR\b|\bPT[ ._-]?BR\b|\bPT[ ._-]?PT\b|\bDUBLADO\b|\bNACIONAL\b/i],
  ['Hindi', /\bHINDI\b|\bHIN\b/i],
  ['Chinese', /\bCHINESE\b|\bCHI\b|\bZH\b|\bMANDARIN\b|\bCANTONESE\b/i],
  ['Japanese', /\bJAPANESE\b|\bJAP\b|\bJA\b/i],
  ['Korean', /\bKOREAN\b|\bKOR\b|\bKO\b/i],
  ['Arabic', /\bARABIC\b|\bARA\b|\bAR\b/i],
  ['Polish', /\bPOLISH\b|\bPOL\b|\bPL\b/i],
  ['Turkish', /\bTURKISH\b|\bTUR\b|\bTR\b/i],
  ['Dutch', /\bDUTCH\b|\bNLD\b|\bNL\b/i],
];

function detectAudioLanguages(fname) {
  const name = String(fname || '');
  const out = [];
  for (const [label, pattern] of AUDIO_LANGUAGE_PATTERNS) {
    if (pattern.test(name) && !out.includes(label)) out.push(label);
  }
  return out;
}

function normalizeAudioLanguageExcludes(value) {
  if (!Array.isArray(value)) return [];
  const canonical = new Map(AUDIO_LANGUAGE_PATTERNS.map(([label]) => [label.toLowerCase(), label]));
  const out = [];
  const seen = new Set();
  for (const entry of value) {
    const text = String(entry || '').trim();
    if (!text) continue;
    const label = canonical.get(text.toLowerCase()) || text;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(label);
  }
  return out;
}

// Translate the saved Setup fields into the filter object the stream builder
// already understands. Kept pure so the cache fingerprint and the filter path
// cannot drift apart.
//
// The legacy `streamFilters` object (old tokens) is only a fallback: once a
// setup carries any modern filter field, the legacy object is ignored whole.
// Otherwise keys the modern fields cannot overwrite (minQuality, maxQuality,
// excludeQualities, cachedOnly, sizes) survive an "Everything" save forever
// and keep dropping every external result (issue #38).
function savedStreamFilters(config = {}) {
  const modernFields = ['filterResolutions', 'filterQualities', 'filterSources', 'filterCodecs',
    'filterHdr', 'filterAudio', 'filterExcludeAudioLanguages', 'filterResOrder', 'filterMinSize', 'filterMaxSize',
    'filterCachedOnly', 'filterCachedStrict'];
  const hasModern = modernFields.some((field) => config && field in config);
  const filters = (!hasModern && config && typeof config.streamFilters === 'object' && config.streamFilters)
    ? { ...config.streamFilters } : {};
  if (Array.isArray(config?.filterResolutions)) filters.resolutions = config.filterResolutions;
  if (Array.isArray(config?.filterQualities)) filters.includeQualities = config.filterQualities;
  if (Array.isArray(config?.filterSources)) filters.includeSources = config.filterSources;
  if (Array.isArray(config?.filterCodecs)) filters.codecs = config.filterCodecs;
  if (Array.isArray(config?.filterHdr)) filters.hdr = config.filterHdr;
  if (Array.isArray(config?.filterAudio)) filters.audio = config.filterAudio;
  if (Array.isArray(config?.filterExcludeAudioLanguages)) filters.excludeAudioLanguages = normalizeAudioLanguageExcludes(config.filterExcludeAudioLanguages);
  if (Array.isArray(config?.filterResOrder)) filters.resolutionOrder = config.filterResOrder;
  const min = Number(config?.filterMinSize);
  if (Number.isFinite(min) && min > 0) filters.minSizeGB = min;
  const max = Number(config?.filterMaxSize);
  if (Number.isFinite(max) && max > 0) filters.maxSizeGB = max;
  if (config?.filterCachedOnly) filters.cachedOnly = true;
  if (config?.filterCachedStrict) filters.cachedOnlyStrict = true;
  return filters;
}

function applyStreamFilters(streams, filters = {}) {
  if (!Array.isArray(streams) || streams.length === 0) return streams;
  const minQ = String(filters.minQuality || '').toLowerCase();
  const maxQ = String(filters.maxQuality || '').toLowerCase();
  const minBytes = (Number(filters.minSizeGB) || 0) * 1024 * 1024 * 1024;
  const maxBytes = (Number(filters.maxSizeGB) || 0) * 1024 * 1024 * 1024;
  const cachedOnly = !!filters.cachedOnly;
  // Strict cached-only (issue #27 follow-up): also drops streams whose cache
  // status is unknown (sources that never report it, such as Knaben or a
  // self-host box). Off by default: strict would hide those sources entirely.
  const cachedOnlyStrict = !!filters.cachedOnlyStrict;
  const exclude = (Array.isArray(filters.excludeQualities) ? filters.excludeQualities : [])
    .map(s => String(s).toUpperCase());
  // Resolution include filter: only keep streams whose resolution is in the allowed set
  const resAllowed = Array.isArray(filters.resolutions) ? filters.resolutions.map(normalizeRes).filter(Boolean) : [];
  const excludedAudioLanguages = new Set(normalizeAudioLanguageExcludes(filters.excludeAudioLanguages).map((value) => value.toLowerCase()));

  return streams.filter(stream => {
    const fname = streamFilename(stream);
    const q = streamQuality(fname).toLowerCase();

    const size = streamSize(stream);
    if (minBytes && size < minBytes) return false;
    if (maxBytes && size > maxBytes) return false;

    if (minQ && (QUALITY_ORDER[q] || 0) < (QUALITY_ORDER[minQ] || 0)) return false;
    if (maxQ && (QUALITY_ORDER[q] || 99) > (QUALITY_ORDER[maxQ] || 99)) return false;

    const qtype = streamQualityType(fname);
    const sourceTags = detectSourceTags(fname);
    if (qtype && exclude.includes(qtype)) return false;
    if (sourceTags.some((tag) => exclude.includes(tag))) return false;
    if (!matchesInclude(filters.includeQualities, sourceTags.length ? sourceTags : (qtype ? [qtype] : []))) return false;
    if (!matchesInclude(filters.includeSources, sourceTags.length ? sourceTags : (qtype ? [qtype] : []))) return false;
    if (!matchesInclude(filters.codecs, detectCodecs(fname))) return false;
    if (!matchesInclude(filters.hdr, detectHdr(fname))) return false;
    if (!matchesInclude(filters.audio, detectAudio(fname))) return false;
    if (excludedAudioLanguages.size && detectAudioLanguages(fname).some((language) => excludedAudioLanguages.has(language.toLowerCase()))) return false;

    if (cachedOnly && streamIsCached(stream) === false) return false;
    if (cachedOnlyStrict && streamIsCached(stream) !== true) return false;

    // Resolution filter: match against both raw and normalized values.
    // When a filter is set, streams with NO detectable resolution are dropped
    // too (the 💩Unknown rows): the user asked for specific resolutions, so
    // an unidentifiable file is noise.
    if (resAllowed.length > 0) {
      const streamRes = normalizeRes(q);
      if (!streamRes || !resAllowed.includes(streamRes)) return false;
    }

    return true;
  });
}

// Release group of a stream for preferred-group ranking (issue #26).
// Scene `-GROUP` suffixes and bracketed/parenthesised anime prefixes,
// normalised to uppercase. Pure.
function parseStreamGroup(stream) {
  const base = String(streamFilename(stream) || '').replace(/\.(mkv|mp4|avi|mov|ts|wmv|m4v|webm)$/i, '');
  const suffix = base.match(/-([A-Za-z0-9]{2,12})$/);
  if (suffix) return suffix[1].toUpperCase();
  const prefix = base.match(/^\[([A-Za-z0-9][A-Za-z0-9 ._-]{1,23})\]/) || base.match(/^\(([A-Za-z0-9][A-Za-z0-9 ._-]{1,23})\)/);
  if (prefix) return prefix[1].toUpperCase();
  return '';
}

// User's ordered group list, cleaned. Pure.
function cleanPreferredGroups(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (const entry of value) {
    const g = String(entry || '').trim().toUpperCase();
    if (g && g.length <= 24 && !out.includes(g)) out.push(g);
    if (out.length >= 20) break;
  }
  return out;
}

// Per-resolution result caps (issue #25 follow-up): keep the first N externals
// per bucket in the already-sorted order, so preferred groups fill their
// buckets first. Owned copies and the user's own custom links are never
// capped. Absent/empty = unlimited (today's behaviour). Pure.
function normalizeResCaps(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const out = {};
  for (const [rawKey, rawVal] of Object.entries(value)) {
    const key = String(rawKey || '').toLowerCase();
    if (!['4k', '1080p', '720p', 'other'].includes(key)) continue;
    const n = Math.floor(Number(rawVal));
    if (Number.isFinite(n) && n > 0) out[key] = n;
  }
  return Object.keys(out).length ? out : null;
}

function resolutionBucket(stream) {
  const q = streamQuality(streamFilename(stream));
  if (q === '4K') return '4k';
  if (q === '1080p' || q === '720p') return q;
  return 'other';
}

function applyResolutionCaps(streams, caps) {
  const norm = normalizeResCaps(caps);
  if (!norm) return streams;
  const counts = {};
  return streams.filter(s => {
    if (s && s._owned) return true;
    const b = resolutionBucket(s);
    const cap = norm[b];
    if (cap == null) return true;
    counts[b] = (counts[b] || 0) + 1;
    return counts[b] <= cap;
  });
}

// Dedup by url / infohash / name, plus same-size (identical file from another
// addon): preferring the earlier stream, so the owned copy wins.
function dedupeStreamsV2(streams) {
  const seen = new Set();
  const seenSize = new Map();
  const out = [];
  for (const s of streams) {
    if (!s || typeof s !== 'object') continue;
    const key = s.infoHash || s.url || s.name || '';
    if (key && seen.has(key)) continue;
    const size = streamSize(s);
    if (size > 0) {
      if (seenSize.has(size)) continue;
      seenSize.set(size, true);
    }
    if (key) seen.add(key);
    out.push(s);
  }
  return out;
}

function applyStreamSort(streams, sort = 'cached-quality', groups, resolutionOrder = []) {
  const key = sort || 'cached-quality';
  // The Setup "resolution order" chip is a tie-breaker, never a replacement
  // for the person's chosen sort or the provider/owned grouping above.
  const order = (Array.isArray(resolutionOrder) ? resolutionOrder : []).map(normalizeRes).filter(Boolean);
  const resRank = (s) => {
    const value = normalizeRes(streamQuality(streamFilename(s)));
    const index = order.indexOf(value);
    return index === -1 ? order.length : index;
  };
  const q = s => QUALITY_ORDER[streamQuality(streamFilename(s)).toLowerCase()] || 0;
  const sz = s => streamSize(s);
  const cached = s => (streamIsCached(s) === true ? 1 : 0);
  const ranked = Array.isArray(groups) && groups.length > 0;
  const gr = s => {
    if (!ranked) return 0;
    const g = parseStreamGroup(s);
    const i = groups.indexOf(g);
    return i === -1 ? groups.length : i;
  };
  const compareBase = (a, b) => {
    // Provider priority is a grouping rule, not a race between upstream
    // response times or file sizes. Keep the selected providers together in
    // their configured order; the user's stream sort still orders each group.
    const providerDiff = compareExternalProviderPriority(a, b);
    const bothExternal = !a._owned && !b._owned && providerDiff !== 0;
    if (bothExternal) return providerDiff;
    if (ranked) {
      // Preferred release groups (issue #26): owned copies stay ahead of
      // everything (the Library-first invariant), then listed groups in the
      // user's order, then everything else under the current sort.
      const od = (b._owned ? 1 : 0) - (a._owned ? 1 : 0);
      if (od !== 0) return od;
      const gd = gr(a) - gr(b);
      if (gd !== 0) return gd;
    }
    if (key === 'quality') { const d = q(b) - q(a); return d !== 0 ? d : sz(b) - sz(a); }
    if (key === 'size') return sz(b) - sz(a);
    if (key === 'cached-size') { const d = cached(b) - cached(a); return d !== 0 ? d : sz(b) - sz(a); }
    if (key === 'owned-size') { const d = (b._owned ? 1 : 0) - (a._owned ? 1 : 0); return d !== 0 ? d : sz(b) - sz(a); }
    // cached-quality (default)
    const d = cached(b) - cached(a);
    if (d !== 0) return d;
    const dq = q(b) - q(a);
    return dq !== 0 ? dq : sz(b) - sz(a);
  };
  return streams.slice().sort((a, b) => {
    const base = compareBase(a, b);
    if (base !== 0 || order.length === 0) return base;
    return resRank(a) - resRank(b);
  });
}

// The discovery stream path depends on the format preset/templates AND the
// discovery filters + sort order, so they all go into the cache-key fingerprint
// (changing any of them must invalidate cached streams). Shared with app.ts so
// the cached-response key and the builder's fmtFp always agree.
// A library projection change (a new file or a new match) must invalidate the
// cached stream responses for that setup. Without it, a file that already
// appears in Recently Added can stay hidden from its episode for the full
// stream TTL, because the response was built before the sync (reported
// 2026-12-11: the file was indexed at 16:07, the stream list was still the
// 14:03 one). The revision is in-memory and resets on restart, which at worst
// causes one extra rebuild.
function libraryRevision(config = {}) {
  try {
    const userKey = require('../providers/index.ts').getUserKey(config);
    if (!userKey) return 0;
    return Number(require('../library/engine.ts').projectionKey(userKey)) || 0;
  } catch {
    return 0;
  }
}

function discoveryStreamKeyParts(config = {}) {
  // Every saved filter field, not just the four the original fingerprint saw:
  // changing a codec/HDR/audio chip must invalidate cached streams too.
  const filters = savedStreamFilters(config);
  const sortKey = (config && config.streamSort) || 'owned-size';
  const preferredGroups = cleanPreferredGroups(config?.preferredGroups);
  const resCaps = normalizeResCaps(config?.maxPerResolution);
  const libRev = libraryRevision(config);
  // Sort- and cap-affecting extras join the fingerprint only when set, so
  // default setups keep their existing cached streams (no global miss).
  const extraFp = [preferredGroups.length ? JSON.stringify(preferredGroups) : '', resCaps ? JSON.stringify(resCaps) : ''].join('|');
  // Stream notices toggle joins the fingerprint so flipping it invalidates
  // cached streams instead of serving stale notice rows.
  const fmtFp = ':' + hashShort(['notice-v4', 'play-v1', 'filter-title-v3', config.streamPreset || '', config.streamNameTemplate || '', config.streamDescTemplate || '', config.streamNotices || '', JSON.stringify(config.streamNoticeTypes || ''), JSON.stringify(filters), sortKey, String(MAX_DISCOVERY_STREAMS), extraFp, libRev ? `lib:${libRev}` : ''].join('|'));
  return { filters, sortKey, fmtFp, preferredGroups, resCaps };
}

async function buildDiscoveryStreams({ config, tmdbApiKey, type, id, lang, customStreams, userKey, externalAddons, requestPolicy, runtime = {} }) {
  const trace = runtime.trace;
  const time = async (name, fn) => {
    try {
      const { timeSpan } = require('../middleware/perf-timing.ts');
      return await timeSpan(trace, name, fn);
    } catch { return fn(); }
  };
  const mapImdb = runtime.imdbToTmdbCached || imdbToTmdbCached;
  const buildOwnedStreams = runtime.buildStreams || buildStreams;
  // Lazy require: the library engine requires the builder, which requires
  // this module, so a top-level import would cycle.
  const hydrateOwned = runtime.hydrateOwnedIndex
    || ((args) => require('../library/engine.ts').hydrateOwnedIndex(args));
  const indexedEngine = runtime.isIndexed
    || (() => require('../library/engine.ts').isIndexed());
  const fetchExternal = runtime.fetchExternalStreams || fetchExternalStreams;
  const addNotices = runtime.applyStreamNotices || applyStreamNotices;
  const streamCache = runtime.cache || cache;
  const parts = String(id).split(':');
  const imdbId = parts[0];
  const season = parts[1];
  const episode = parts[2];
  const customMatch = matchCustomStreams(customStreams, { type, id, season, episode, config });
  const mapped = tmdbApiKey ? await time('tmdb:imdb-map', () => mapImdb(tmdbApiKey, imdbId)) : null;
  const tmdbId = mapped?.tmdbId;
  const noticeConfig = providers.activeProviders(config).length > 0 || externalAddons.length > 0
    ? config
    : { ...config, streamNotices: 'off' };

  const { filters, sortKey, fmtFp, preferredGroups, resCaps } = discoveryStreamKeyParts(config);

  // Owned bridge: the user's library copy is ALWAYS listed for a tt: id, even
  // when no external stream addons are configured. (v4.6.0 accidentally gated
  // this behind externalAddons.length > 0: see regressions/4.6.0.)
  const ownedPromise = mapped && userKey && providers.activeProviders(config).length > 0
    ? (() => {
        const ownedKey = streamCache.makeKey('stream', type, tmdbId, season || '', episode || '', userKey + fmtFp, matchVersion());
        return streamCache.get(ownedKey).then(async ownedHit => {
          if (ownedHit) return ownedHit.streams || [];
          // Load this title's owned rows from the library index first. The
          // stream builder reads an in-process index that only meta/library
          // requests filled, so a title opened from another addon (Cinemeta,
          // the player's own library) found nothing and showed no cloud copy.
          const hydrated = await time('pg:owned-hydrate', () => hydrateOwned({ userKey, tmdbId })).catch(() => -1);
          // Indexed engine: no indexed rows for this title means there is no
          // owned copy. Never fall through to the legacy provider scan here.
          // buildStreams would fetchDownloads() and match every file in the
          // account for a title that cannot be owned, on every cold request.
          // With a 4,000-title library that made opening an unowned tt: title
          // (the normal discovery case) take seconds before a response.
          if (indexedEngine() && hydrated === 0) {
            await streamCache.set(ownedKey, { streams: [] }, 60);
            return [];
          }
          // Custom mappings are appended after external streams below. Keep
          // this owned-only bridge free of mapping rows so they cannot be
          // duplicated or sorted into the owned block.
          const streams = await time('owned-bridge-fetch', () => buildOwnedStreams(config, tmdbApiKey, type, tmdbId, season, episode, lang, [], userKey, { skipTmdbFallback: true, imdbId, trace, lazyLinks: true }));
          const hasTransientNotice = streams.some(stream => stream?._transientNotice);
          const hasRealStream = streams.some(stream => stream && !stream._notice);
          await streamCache.set(ownedKey, { streams }, hasTransientNotice || !hasRealStream ? 60 : TTL_STREAM);
          return streams;
        });
      })().catch((err: any) => {
        // A provider failure in the owned bridge must never take the external
        // addons down with it. The Oracle logs showed a Real-Debrid
        // "Unexpected response format from /torrents" aborting the whole
        // discovery request (no [Stream] tt... line, no external rows).
        console.warn('[Stream] owned bridge failed, keeping external streams:', err?.message || 'error');
        return [];
      })
    : Promise.resolve([]);
  // Start upstream fetching before the owned lookup finishes. These are fully
  // independent after IMDb→TMDB resolution, so serialising them only adds cold
  // request latency.
  let knabenMetadata: any = Promise.resolve(null);
  const needsTitle = externalAddons.includes('knaben')
    || externalAddons.some((id: any) => ['piratebay', 'yts', 'nyaa', 'therarbg', 'limetorrents', 'bitdig', 'torrentdownloads'].includes(String(id)))
    || externalAddons.some((id: any) => /^indexer-[12]$/.test(String(id)));
  if (needsTitle && tmdbId) {
    // Start metadata lookup in parallel with all other external addons. A
    // slow TMDB response for KNABEN must not delay Torrentio, Comet, etc.
    const titleBudget = Math.min(5000, Math.max(750, Number(requestPolicy?.externalMs) || 5000));
    knabenMetadata = withDeadline(
      time('tmdb:knaben-title', () => getMetadata(tmdbApiKey, tmdbId, type === 'movie' ? 'movie' : 'tv', lang))
        .then((meta: any) => {
          const date = meta?.released || meta?.releaseInfo || meta?.release_date || meta?.first_air_date;
          return { title: meta?.name || meta?.title || null, year: date ? String(date).slice(0, 4) : null };
        }).catch(() => null),
      titleBudget,
      null,
    );
  }
  const externalRuntime = { aioStreams: runtime.aioStreams, trace, knabenMetadata, season, episode, token: runtime.token, origin: runtime.origin };
  // A tracked fan-out exposes a snapshot of the sources that already answered,
  // so the owned gate below can answer without waiting for slow scrapers.
  const externalRun = externalAddons.length === 0
    ? null
    : typeof runtime.startExternalStreams === 'function'
      ? runtime.startExternalStreams(externalAddons, config, type, id, requestPolicy?.externalMs, externalRuntime)
      : { promise: fetchExternal(externalAddons, config, type, id, requestPolicy?.externalMs, externalRuntime), snapshot: null };
  const externalPromise = externalRun ? time('external:all', () => externalRun.promise) : Promise.resolve([]);

  // Cloud copy first, and do not make the player wait for it (issue #25).
  // With earlyReturnOnOwned on, the moment the owned bridge produces a real
  // stream the answer goes out with the sources that already arrived; the
  // remaining scrapes keep running only for the response cache. Without an
  // owned copy the full budget still applies, so the external list is complete.
  const ownedStreams = await ownedPromise;
  const hasOwnedCopy = (ownedStreams || []).some((stream: any) => stream && !stream._notice && !stream._transientNotice);
  let earlyReturned = false;
  let allExternal: any[] = [];
  if (externalRun) {
    if (config?.earlyReturnOnOwned === true && hasOwnedCopy) {
      const graceMs = Math.max(0, Number(runtime.earlyReturnGraceMs) || OWNED_EARLY_GRACE_MS);
      const settled = await new Promise<any>(resolve => {
        const timer = setTimeout(() => resolve(null), graceMs);
        if (typeof timer.unref === 'function') timer.unref();
        externalRun.promise.then((rows: any) => { clearTimeout(timer); resolve(rows); }, () => { clearTimeout(timer); resolve([]); });
      });
      if (settled === null) {
        earlyReturned = true;
        allExternal = typeof externalRun.snapshot === 'function' ? externalRun.snapshot() : [];
        // The fan-out finishes on its own; never leave a rejection unhandled.
        Promise.resolve(externalRun.promise).catch(() => {});
      } else {
        allExternal = settled;
      }
    } else {
      allExternal = await externalPromise;
    }
  }

  // No external addons configured: owned copies stay first, followed by exact
  // personal mappings and then backward-compatible global rows.
  if (externalAddons.length === 0) {
    const owned = sortKey ? applyStreamSort(ownedStreams, sortKey, preferredGroups, filters.resolutionOrder) : ownedStreams;
    const streams = [...owned, ...customMatch.exact, ...customMatch.global];
    const noticed = await addNotices(streams, { config: noticeConfig, tmdbApiKey, tmdbId, type });
    return { streams: noticed, ownedCount: owned.length, externalCount: 0, customCount: customMatch.streams.length, earlyReturned: false };
  }

  // Tag owned streams so dedup prefers them and they're always "cached".
  const ownedTagged = (ownedStreams || []).map(s => ({ ...s, _owned: true }));

  // Filter the external noise BEFORE capping: the resolution/quality filter
  // needs to see ALL resolutions to pick the right ones (e.g. 1080p when 4K
  // is excluded). The total cap is applied AFTER filtering.
  const externalFiltered = applyStreamFilters(allExternal, filters);
  // No total cap: the resolution filter is the only gate, matching AIOStreams.
  const externalCapped = externalFiltered;
  const externalFmt = externalCapped.map(s => ({
    ...reformatExternalStream(s, s?._debridProviderId || null, config),
    _externalPriority: s._externalPriority,
  }));

  let streams = dedupeStreamsV2([...ownedTagged, ...externalFmt]);
  const afterDedupeExternal = streams.filter((s: any) => !s._owned).length;
  if (sortKey) streams = applyStreamSort(streams, sortKey, preferredGroups, filters.resolutionOrder);
  // Per-resolution caps (a setup choice; absent = unlimited). Owned copies
  // and the user's own custom links are never capped; the MAX trim below
  // keeps the same guarantee.
  if (resCaps) streams = applyResolutionCaps(streams, resCaps);
  const afterCapsExternal = streams.filter((s: any) => !s._owned).length;
  // Trim the external tail to keep the payload small. Owned copies survive.
  if (streams.length > MAX_DISCOVERY_STREAMS) {
    const before = streams.length;
    const kept = [];
    for (const s of streams) {
      if (kept.length >= MAX_DISCOVERY_STREAMS && !s._owned) continue;
      kept.push(s);
    }
    streams = kept;
    console.log(`[Stream] capped external streams ${before} → ${streams.length}`);
  }
  const existingUrls = new Set(streams.map(stream => stream?.url).filter(Boolean));
  const personal = [...customMatch.exact, ...customMatch.global].filter(stream => {
    if (!stream.url || existingUrls.has(stream.url)) return false;
    existingUrls.add(stream.url);
    return true;
  });
  streams.push(...personal);
  // Diagnosis for "only cloud shows" (issue #38): rows arrived but a later
  // stage dropped every one. Log the stage counts and the applied filter
  // object (the user's own filter choices, never credentials) so the next
  // report names the exact stage instead of another guess.
  if (allExternal.length > 0 && afterCapsExternal === 0 && personal.length === 0) {
    console.log(`[Stream] external dropped ${id}: fetched=${allExternal.length} afterFilters=${externalFiltered.length} afterDedupe=${afterDedupeExternal} afterCaps=${afterCapsExternal} filters=${JSON.stringify(filters)} resCaps=${JSON.stringify(resCaps)}`);
  }
  streams = await addNotices(streams, { config: noticeConfig, tmdbApiKey, tmdbId, type });

  return { streams, ownedCount: ownedStreams.length, externalCount: allExternal.length, customCount: personal.length, earlyReturned };
}

export interface DiscoveryApi {
  buildDiscoveryCatalog: any;
  buildDiscoveryMeta: any;
  buildDiscoveryStreams: any;
  discoveryStreamKeyParts: any;
  applyStreamSort: any;
  applyStreamFilters: any;
  savedStreamFilters: any;
  parseStreamGroup: any;
  cleanPreferredGroups: any;
  normalizeResCaps: any;
  applyResolutionCaps: any;
}

module.exports = { buildDiscoveryCatalog, buildDiscoveryMeta, buildDiscoveryStreams, discoveryStreamKeyParts, applyStreamSort, applyStreamFilters, savedStreamFilters, parseStreamGroup, cleanPreferredGroups, normalizeResCaps, applyResolutionCaps } satisfies DiscoveryApi;
