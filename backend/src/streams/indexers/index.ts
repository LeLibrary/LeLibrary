// Native indexer aggregation: turn infohash hits from the public sources
// (and the user's own Torznab/Newznab boxes) into Stremio stream rows.
//
// The rows mirror the Knaben shape exactly: a display name, a description,
// a first-party play URL that resolves through the user's own debrid account
// and 302-redirects, plus the source/priority tags the sorter honours.
// Fetch-only: magnets are cached for playback resolution only; a picked
// result is submitted to the user's debrid account, never streamed here.
const streamCache = require('../../runtime/cache.ts');
const { hitMatchesTitle, hitMatchesEpisode, hitMatchesImdb } = require('./title-match.ts');

const SOURCES: Record<string, { name: string; fetch: (media: any, timeoutMs: number, limit: number, onOutcome?: (err: any) => void) => Promise<any[]> }> = {
  piratebay: { name: 'The Pirate Bay', fetch: (media: any, timeoutMs: number, limit: number, onOutcome?: (err: any) => void) => require('./thepiratebay.ts').fetchPirateBay(media, timeoutMs, limit, onOutcome) },
  yts: { name: 'YTS', fetch: (media: any, timeoutMs: number, limit: number, onOutcome?: (err: any) => void) => require('./yts.ts').fetchYts(media, timeoutMs, limit, onOutcome) },
  nyaa: { name: 'Nyaa', fetch: (media: any, timeoutMs: number, limit: number, onOutcome?: (err: any) => void) => require('./nyaa.ts').fetchNyaa(media, timeoutMs, limit, onOutcome) },
  therarbg: { name: 'TheRARBG', fetch: (media: any, timeoutMs: number, limit: number, onOutcome?: (err: any) => void) => require('./therarbg.ts').fetchTheRarbg(media, timeoutMs, limit, onOutcome) },
  limetorrents: { name: 'LimeTorrents', fetch: (media: any, timeoutMs: number, limit: number, onOutcome?: (err: any) => void) => require('./limetorrents.ts').fetchLimeTorrents(media, timeoutMs, limit, onOutcome) },
  bitdig: { name: 'BitTorrent DHT', fetch: (media: any, timeoutMs: number, limit: number, onOutcome?: (err: any) => void) => require('./bitdig.ts').fetchBitDig(media, timeoutMs, limit, onOutcome) },
  torrentdownloads: { name: 'TorrentDownloads', fetch: (media: any, timeoutMs: number, limit: number, onOutcome?: (err: any) => void) => require('./torrentdownloads.ts').fetchTorrentDownloads(media, timeoutMs, limit, onOutcome) },
};

const SOURCE_IDS = Object.keys(SOURCES);

// One shared magnet cache for every hash-based source (Knaben keeps its own
// key so in-flight links never miss). A claimed magnet is the playback
// input; the name is only a fallback filename if the source gave no magnet.
async function rememberMagnets(hits: any[]): Promise<void> {
  const entries = [];
  for (const hit of hits) {
    const hash = String(hit?.hash || '').trim().toLowerCase();
    if (!/^[a-f0-9]{40}$/.test(hash)) continue;
    const name = String(hit?.name || '').slice(0, 300);
    const magnet = typeof hit?.magnetUrl === 'string' && hit.magnetUrl.startsWith('magnet:?')
      ? hit.magnetUrl
      : `magnet:?xt=urn:btih:${hash}&dn=${encodeURIComponent(name)}`;
    entries.push({ key: streamCache.makeKey('indexermagnet', hash), value: magnet, ttl: 24 * 60 * 60 });
  }
  if (entries.length) await streamCache.mset(entries).catch(() => {});
}

// Pure: hits -> Stremio rows for one native source. Exported for tests.
function buildRows(sourceId: string, hits: any[], providers: string[], token: string, origin: string): any[] {
  const source = SOURCES[sourceId];
  if (!source || !token || !origin) return [];
  const cleanOrigin = String(origin).replace(/\/+$/, '');
  const out = [];
  const seen = new Set<string>();
  for (const hit of hits) {
    const hash = String(hit?.hash || '').trim().toLowerCase();
    if (!/^[a-f0-9]{40}$/.test(hash)) continue;
    const name = String(hit?.name || '').slice(0, 300);
    if (!name) continue;
    for (const provider of providers) {
      const key = `${provider}:${hash}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const detail = [source.name, hit?.tracker && hit.tracker !== source.name ? hit.tracker : null, Number(hit?.seeders) > 0 ? `${hit.seeders} seeders` : null]
        .filter(Boolean).join(' · ');
      out.push({
        name: `${name} [${provider.toUpperCase()}]`,
        description: `🧲 ${detail || source.name}`,
        url: `${cleanOrigin}/${encodeURIComponent(token)}/indexer/play/${sourceId}/${provider}/${hash}.json?name=${encodeURIComponent(name)}`,
        behaviorHints: { filename: name, videoSize: Number(hit?.size) > 0 ? Number(hit.size) : undefined },
        _sourceAddon: source.name,
        _sourceAddonId: sourceId,
        _debridProviderId: provider,
        _infoHash: hash,
        _indexerSeeders: Number(hit?.seeders) || 0,
      });
    }
  }
  return out;
}

// Fetch one native source. Never throws: one slow/broken source returns [].
async function fetchIndexerStreams(sourceId: string, media: any, providers: string[], token: string, origin: string, timeoutMs = 5000, onOutcome?: (outcome: 'ok' | 'error', err?: any) => void): Promise<any[]> {
  if (!SOURCES[sourceId] || !Array.isArray(providers) || !providers.length) return [];
  try {
    const hits = await SOURCES[sourceId].fetch(media, timeoutMs, 30, (err: any) => onOutcome?.('error', err));
    if (!hits.length) return [];
    // A numeric or very short title matches unrelated releases on a keyword
    // search; keep only hits that carry the whole title (issue #33). A title
    // with a real word is never filtered, so anime and non-Latin titles keep
    // whatever their index returns.
    const usable = hits.filter((hit: any) => hitMatchesTitle(hit?.name, media?.title, media?.anime === true)
      && (media?.anime === true || hitMatchesEpisode(hit?.name, media?.season, media?.episode))
      && hitMatchesImdb(hit?.imdbId, media?.imdbId));
    if (!usable.length) return [];
    await rememberMagnets(usable);
    return buildRows(sourceId, usable, providers, token, origin);
  } catch (err: any) {
    onOutcome?.('error', err);
    return [];
  }
}

// Fetch one self-host box (Torznab/Newznab). Secrets arrive via the sealed
// keys only; nothing here is logged or cached. Never throws.
async function fetchBoxStreams(box: any, boxSecrets: any, media: any, providers: string[], token: string, origin: string, timeoutMs = 8000, onOutcome?: (outcome: 'ok' | 'error', err?: any) => void): Promise<any[]> {
  const id = String(box?.id || '');
  const name = String(box?.name || 'Indexer box').slice(0, 60);
  const url = boxSecrets?.url;
  const apiKey = boxSecrets?.apiKey;
  if (!id || !url || !apiKey || !Array.isArray(providers) || !providers.length) return [];
  try {
    const rawHits = await require('./torznab.ts').searchIndexer(
      { type: box?.type, url, apiKey }, media,
      { timeoutMs, limit: 50, onOutcome: (err: any) => onOutcome?.('error', err) },
    );
    const hits = rawHits.filter((hit: any) => hitMatchesTitle(hit?.name, media?.title, media?.anime === true)
      && (media?.anime === true || hitMatchesEpisode(hit?.name, media?.season, media?.episode))
      && hitMatchesImdb(hit?.imdbId, media?.imdbId));
    if (!hits.length) return [];
    await rememberMagnets(hits);
    const cleanOrigin = String(origin || '').replace(/\/+$/, '');
    if (!token || !cleanOrigin) return [];
    const out = [];
    const seen = new Set<string>();
    for (const hit of hits) {
      const hash = String(hit?.hash || '').trim().toLowerCase();
      if (!/^[a-f0-9]{40}$/.test(hash)) continue;
      const hitName = String(hit?.name || '').slice(0, 300);
      if (!hitName) continue;
      for (const provider of providers) {
        const key = `${provider}:${hash}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          name: `${hitName} [${provider.toUpperCase()}]`,
          description: `🧲 ${name}${Number(hit?.seeders) > 0 ? ` · ${hit.seeders} seeders` : ''}`,
          url: `${cleanOrigin}/${encodeURIComponent(token)}/indexer/play/box-${id}/${provider}/${hash}.json?name=${encodeURIComponent(hitName)}`,
          behaviorHints: { filename: hitName, videoSize: Number(hit?.size) > 0 ? Number(hit.size) : undefined },
          _sourceAddon: name,
          _sourceAddonId: `box-${id}`,
          _debridProviderId: provider,
          _infoHash: hash,
          _indexerSeeders: Number(hit?.seeders) || 0,
        });
      }
    }
    return out;
  } catch (err: any) {
    onOutcome?.('error', err);
    return [];
  }
}

export interface IndexersApi {
  SOURCES: any;
  SOURCE_IDS: any;
  buildRows: any;
  rememberMagnets: any;
  fetchIndexerStreams: any;
  fetchBoxStreams: any;
}

module.exports = {
  SOURCES,
  SOURCE_IDS,
  buildRows,
  rememberMagnets,
  fetchIndexerStreams,
  fetchBoxStreams,
} satisfies IndexersApi;
