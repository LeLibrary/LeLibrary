// Pure cache-state and debrid-service facts for one stream row.
//
// Community addons encode this in different places:
//   - AIOStreams extra stream fields (behaviorHints.service / cached)
//   - Torrentio / Meteor / Jackettio: "[TB+] Addon" vs "[TB download] Addon"
//   - Comet: "[TB⚡] Comet" vs "[TB⬇️] Comet"
//   - MediaFusion: "MediaFusion [TB ⚡️]" vs "MediaFusion [TB ⏳]"
//   - LeLibrary's own rows: _debridProviderId / isCached / _owned
// The formatter must not assume every external row is cached (it did that
// before: service.cached was hardcoded true), and the cached-only filters must
// read the same facts the display reads.
//
// A result is always { providerId, cached } with either part allowed to be
// null when the addon did not state it.

type ServiceAlias = readonly [id: string, aliases: readonly string[]];

const SERVICE_ALIASES: readonly ServiceAlias[] = [
  ['realdebrid', ['real-debrid', 'real debrid', 'realdebrid', 'rd']],
  ['torbox', ['torbox', 'tor box', 'trb', 'tb']],
  ['alldebrid', ['all-debrid', 'all debrid', 'alldebrid', 'ad']],
  ['premiumize', ['premiumize', 'pm']],
  ['debridlink', ['debrid-link', 'debrid link', 'debridlink', 'dl']],
  ['offcloud', ['offcloud', 'off cloud', 'oc']],
  ['easydebrid', ['easydebrid', 'easy debrid', 'ed']],
  ['debrider', ['debrider', 'dbd', 'der', 'dr', 'db']],
  ['pikpak', ['pikpak', 'pkp', 'pp']],
  ['putio', ['put.io', 'putio', 'po']],
  ['seedr', ['seedr', 'sdr', 'sr']],
  ['stremthru', ['stremthru newz', 'stremthrunewz', 'stremthru_newz', 'stremthru', 'st']],
  ['torrin', ['torrin', 'trn', 'tr']],
  ['nntp', ['stremio nntp', 'stremionntp', 'stremio-nntp', 'nntp', 'nn', 'un']],
  ['nzbdav', ['nzbdav', 'nd']],
  ['altmount', ['altmount', 'am']],
  ['qbittorrent', ['qbittorrent', 'qbit', 'qb']],
  ['aiostreams', ['aio usenet', 'native usenet', 'aio']],
  ['easynews', ['easynews', 'en']],
  ['webdav', ['webdav', 'dav']],
  // LeLibrary's own service ids that are not debrid providers but still get
  // a service badge when an addon reports them.
  ['easynewsplus', ['easynewsplus', 'easynews+']],
  ['easynewspp', ['easynewspp', 'easynews++']],
];

const PROVIDER_IDS = new Set([
  'torbox', 'realdebrid', 'alldebrid', 'premiumize', 'debridlink', 'offcloud',
  'easydebrid', 'debrider', 'pikpak', 'putio', 'seedr', 'stremthru', 'torrin',
  'nntp', 'nzbdav', 'altmount', 'qbittorrent', 'aiostreams', 'easynews', 'webdav',
  'easynewsplus', 'easynewspp', 'custom',
]);

const TOKEN_ALIAS_TO_ID = new Map<string, string>();
for (const [id, aliases] of SERVICE_ALIASES) {
  for (const alias of aliases) TOKEN_ALIAS_TO_ID.set(alias.toLowerCase(), id);
}
const ALIAS_TO_ID = new Map<string, string>(TOKEN_ALIAS_TO_ID);
for (const id of PROVIDER_IDS) ALIAS_TO_ID.set(id, id);

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Longest first so "Real-Debrid" wins over "RD", and "StremThru Newz" over "ST".
const TOKEN_RE = new RegExp(
  `(?<![A-Za-z0-9])(${[...TOKEN_ALIAS_TO_ID.keys()]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join('|')})(?![A-Za-z0-9])`,
  'i',
);

// Negative markers are checked first: "Not Cached"/"Uncached"/"download"
// contain letters that would otherwise read as a positive "Cached".
const NEGATIVE_RE = /(?:\[[A-Z]{2,4}\s+DOWNLOAD\]|\b(?:UNCACHED|NOT[\s._-]*CACHED|DOWNLOAD)\b|⏳|⬇|☁|🎟)/i;
// ⚡/✅/🚀/🌩/📫 match AIOStreams' cachedSymbols; "instant" is used by some
// Stremio addons. The bracket form [+ ] only applies after a service token
// (handled by followedByPlus).
const POSITIVE_RE = /(?:\[[A-Z]{2,5}\+\]|\b(?:CACHED|INSTANT)\b|⚡|✅|🚀|🌩|📫|🎫)/i;

function normalizeServiceId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim().toLowerCase();
  if (!raw) return null;
  const mapped = ALIAS_TO_ID.get(raw);
  if (mapped) return mapped;
  // Known long service ids may be supplied with a namespace or punctuation
  // ("torbox_service", "real-debrid"). Try the normalised compact form too.
  const compact = raw.replace(/[^a-z0-9]/g, '');
  for (const [alias, id] of ALIAS_TO_ID) {
    if (alias.replace(/[^a-z0-9]/g, '') === compact) return id;
  }
  return null;
}

function serviceMatch(text: string): { id: string; end: number } | null {
  const match = TOKEN_RE.exec(text);
  if (!match) return null;
  const id = TOKEN_ALIAS_TO_ID.get(match[1].toLowerCase());
  if (!id) return null;
  return { id, end: match.index + match[0].length };
}

function isCacheTail(value: string): boolean {
  const tail = value.trim();
  if (!tail) return true;
  return /^(?:\+|download\b|cached\b|uncached\b|not\s+cached\b|instant\b|⚡|✅|🚀|🌩|📫|⏳|⬇|☁)/i.test(tail);
}

function bracketServiceMatch(text: string): { id: string; end: number; text: string } | null {
  // Standard addons put the service in a short bracket tag ("[TB+]",
  // "[TB download]", "[TB⚡]"), often inside an addon line that may also name
  // the addon. Scan brackets first so a service word in a release/addon title
  // cannot win over the actual tag. The bracket must actually be a cache tag:
  // "[WD-13]" or a release name containing "WEB-DL" is not a service marker.
  const bracketRe = /\[([^\]\r\n]{1,60})\]/g;
  let match: RegExpExecArray | null;
  while ((match = bracketRe.exec(text))) {
    const inner = match[1];
    const found = serviceMatch(inner);
    if (!found) continue;
    const before = inner.slice(0, inner.search(TOKEN_RE)).trim();
    const after = inner.slice(found.end).trim();
    if (before || !isCacheTail(after)) continue;
    // Offset relative to the full text so a + after the token is read right.
    const offset = match.index + 1;
    return { id: found.id, end: offset + found.end, text };
  }
  return null;
}

function parentheticalServiceMatch(text: string): { id: string; cached: boolean } | null {
  // AIOStreams' TorBox formatter writes "Addon (Instant TB)" vs "Addon (TB)".
  const parenRe = /\(([^()\r\n]{1,40})\)/g;
  let match: RegExpExecArray | null;
  while ((match = parenRe.exec(text))) {
    const inner = match[1].trim();
    const instant = /^instant\b/i.test(inner);
    const tokenText = instant ? inner.replace(/^instant\b/i, '').trim() : inner;
    const found = serviceMatch(tokenText);
    if (!found || tokenText.slice(found.end).trim()) continue;
    return { id: found.id, cached: instant };
  }
  return null;
}

function namedServiceMatch(text: string): { id: string; end: number } | null {
  // Unbracketed templates ("Real-Debrid ⚡ Addon", "TB+ Addon"). Short codes
  // need a cache marker directly beside them; otherwise "WEB-DL" would match
  // "DL" inside an ordinary release name.
  const global = new RegExp(TOKEN_RE.source, 'gi');
  let match: RegExpExecArray | null;
  while ((match = global.exec(text))) {
    const alias = match[1].toLowerCase();
    const id = TOKEN_ALIAS_TO_ID.get(alias);
    if (!id) continue;
    const end = match.index + match[0].length;
    const after = text.slice(end);
    const before = text.slice(0, match.index);
    const besideMarker = /^\s*\+/.test(after)
      || /^(?:\s*)(?:⚡|✅|🚀|🌩|📫|⏳|⬇|☁)/.test(after)
      || /(?:⚡|✅|🚀|🌩|📫|⏳|⬇|☁)\s*$/.test(before);
    if (alias.length >= 4 || besideMarker) return { id, end };
  }
  return null;
}

function markerState(text: string, followedByPlus: boolean): boolean | null {
  if (!text) return followedByPlus ? true : null;
  if (NEGATIVE_RE.test(text)) return false;
  if (followedByPlus || POSITIVE_RE.test(text)) return true;
  return null;
}


const INFO_HASH_RE = /^[a-f0-9]{40}$/i;

function extractInfoHash(stream: any): string | null {
  if (!stream || typeof stream !== 'object') return null;
  for (const raw of [stream._infoHash, stream.infoHash]) {
    const value = String(raw || '').trim().toLowerCase();
    if (INFO_HASH_RE.test(value)) return value;
  }
  const url = typeof stream.url === 'string' ? stream.url : '';
  if (!url) return null;
  // Magnet links, and Torrentio's /resolve/{service}/{key}/{hash}/... URLs.
  const magnet = url.match(/[?&]xt=urn:btih:([a-f0-9]{40})(?:&|$)/i);
  if (magnet) return magnet[1].toLowerCase();
  const resolve = url.match(/\/resolve\/[^/]+\/[^/]+\/([a-f0-9]{40})(?:\/|$)/i);
  if (resolve) return resolve[1].toLowerCase();
  return null;
}

function parseStreamCacheInfo(stream: any): { providerId: string | null; cached: boolean | null } {
  if (!stream || typeof stream !== 'object') return { providerId: null, cached: null };
  if (stream._owned === true) {
    return { providerId: normalizeServiceId(stream._debridProviderId), cached: true };
  }

  const behaviorHints = stream.behaviorHints && typeof stream.behaviorHints === 'object'
    ? stream.behaviorHints : {};
  let providerId = normalizeServiceId(stream._debridProviderId)
    || normalizeServiceId(behaviorHints.service)
    || normalizeServiceId(stream.service);
  let cached: boolean | null = null;
  // `isCached === null` is an explicit "could not verify" from our provider
  // check; it must override the addon's marker.
  const explicitUnknown = stream.isCached === null;
  if (typeof stream.isCached === 'boolean') cached = stream.isCached;
  else if (!explicitUnknown && typeof behaviorHints.cached === 'boolean') cached = behaviorHints.cached;
  else if (!explicitUnknown && typeof stream.cached === 'boolean') cached = stream.cached;

  const name = typeof stream.name === 'string' ? stream.name : '';
  const bracket = bracketServiceMatch(name);
  const paren = bracket ? null : parentheticalServiceMatch(name);
  const found = bracket || null;
  const named = !bracket && !paren ? namedServiceMatch(name) : null;
  const serviceFound = found || (named ? { ...named, text: name } : null) || null;
  if (serviceFound) {
    if (!providerId) providerId = serviceFound.id;
    if (cached === null && !explicitUnknown) {
      const followedByPlus = /^\s*\+/.test(serviceFound.text.slice(serviceFound.end));
      const marker = markerState(name, followedByPlus);
      // A service label without a cache marker (an addon name or our own
      // "[TORBOX]" row) says nothing either way: leave it unknown rather than
      // inventing an uncached state.
      if (marker !== null) cached = marker;
    }
  } else if (paren) {
    if (!providerId) providerId = paren.id;
    if (cached === null && !explicitUnknown) cached = markerState(name, false) ?? paren.cached;
  } else if (cached === null && !explicitUnknown) {
    cached = markerState(name, false);
  }

  // Some AIOStreams formatters put the cache/service facts in the description
  // only (prism: "⚡Ready ... (TB)", tamtaro: "[TB] Addon", etc.). Read the
  // details as a fallback without letting an ordinary release title decide.
  const details = typeof stream.description === 'string' ? stream.description
    : typeof stream.title === 'string' ? stream.title : '';
  if (details) {
    if (!providerId) {
      const detailService = bracketServiceMatch(details) || parentheticalServiceMatch(details);
      if (detailService) providerId = detailService.id;
    }
    if (cached === null && !explicitUnknown) {
      if (/(?:❌\s*Not\s+Ready|\bUNCACHED\b|\bNOT[\s._-]*CACHED\b|⏳|🎟)/i.test(details)) cached = false;
      else if (/(?:⚡\s*Ready|\bCACHED\b|✅|🚀|🌩|📫|🎫)/i.test(details)) cached = true;
    }
  }

  return { providerId, cached };
}

// Annotate raw addon rows after fetching so both the filters (which run before
// formatting) and the formatter see the same provider/cache facts.
function annotateStreamCacheInfo<T extends Record<string, any>>(rows: T[]): T[] {
  if (!Array.isArray(rows)) return rows;
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const target = row as Record<string, any>;
    const info = parseStreamCacheInfo(row);
    if (info.providerId && !target._debridProviderId) target._debridProviderId = info.providerId;
    if (typeof info.cached === 'boolean') target.isCached = info.cached;
    if (!target._infoHash) {
      const hash = extractInfoHash(target);
      if (hash) target._infoHash = hash;
    }
  }
  return rows;
}

export interface StreamCacheInfoApi {
  parseStreamCacheInfo: typeof parseStreamCacheInfo;
  annotateStreamCacheInfo: typeof annotateStreamCacheInfo;
  normalizeServiceId: typeof normalizeServiceId;
  extractInfoHash: typeof extractInfoHash;
}

module.exports = {
  parseStreamCacheInfo,
  annotateStreamCacheInfo,
  normalizeServiceId,
  extractInfoHash,
} satisfies StreamCacheInfoApi;
