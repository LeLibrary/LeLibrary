// @ts-nocheck
// Shared compilation of an account Collection context into the small set of
// things the addon and its platform adapters need.  The editor stores a
// friendly document; neither app.ts nor the Nuvio push code should each invent
// their own interpretation of that document.

function sourceCatalogId(source = {}) {
  return String(source.catalogId || source.id || '').trim();
}

// Whether LeLibrary Movie Collections (the owned franchise collection and its
// browse catalog) is switched on. The current studio stores the switch as the
// hidden `_nativeFranchiseCollection` marker (or an older pseudo Home row for
// `torbox-collections`) in `collectionHomeRows`; legacy tokens use
// `catalogFranchises` (absent/true = on). A saved Home layout without the row
// is off even if the legacy flag was never written, so the manifest, search
// and collections.json all follow the same switch as the Nuvio push plan.
function franchiseCollectionsEnabled(config = {}) {
  const cfg = config && typeof config === 'object' ? config : {};
  const rows = Array.isArray(cfg.collectionHomeRows) ? cfg.collectionHomeRows : [];
  if (rows.some((row) => row && row.enabled !== false && (
    row._nativeFranchiseCollection === true
    || sourceCatalogId(row.source || {}) === 'torbox-collections'
  ))) return true;
  if (cfg.catalogFranchises === false) return false;
  if (Array.isArray(cfg.collectionHomeRows)) return false;
  if (cfg.catalogFranchises === true) return true;
  // Settle In / Move In keep the switch in the Home/Collections picker; with
  // no saved marker (and no saved layout at all) it is still off. Legacy
  // tokens and Quick Look have no picker and keep the historical default on.
  const scope = cfg.__configScope;
  if (scope && scope.type === 'config' && (scope.tier === 'partial' || scope.tier === 'full')) return false;
  return true;
}

// Library catalogue prefixes that hold the same rows for every provider
// (torbox-movies, rd-movies, am-movies, ...). A saved document can outlive a
// provider switch: a Hub built while TorBox was connected keeps pointing at
// torbox-* after the setup moved to AltMount, and Nuvio then cannot resolve
// its folders. Remap those ids to an active provider's prefix before the plan
// is compiled; the special collections rows keep their fixed ids.
const LIBRARY_CATALOG_PREFIXES = new Set(['torbox', 'rd', 'ad', 'pm', 'dl', 'oc', 'dav', 'am', 'nzbdav', 'st']);

function libraryCatalogPrefix(catalogId) {
  const id = String(catalogId || '');
  // The collections rows keep fixed torbox-* ids whatever the provider is
  // (torbox-collections, torbox-collection-<key>); they are not library rows
  // and must never count as an active provider prefix, or a stale torbox-*
  // folder source looks "already active" and is never remapped.
  if (/^[a-z0-9]+-collections?$/.test(id) || /^[a-z0-9]+-collection-/.test(id)) return '';
  const match = id.match(/^([a-z0-9]+)-(.+)$/);
  return match && LIBRARY_CATALOG_PREFIXES.has(match[1]) ? match[1] : '';
}

function remapLibraryCatalogId(catalogId, activePrefixes, primaryPrefix) {
  const id = String(catalogId || '');
  const prefix = libraryCatalogPrefix(id);
  if (!prefix || !primaryPrefix || activePrefixes.includes(prefix)) return id;
  const rest = id.slice(prefix.length + 1);
  // collections / collection-<key> are fixed special rows, not library rows.
  if (/^collections?(-|$)/.test(rest)) return id;
  return `${primaryPrefix}-${rest}`;
}

// Deep copy with any `catalogId` and any `sources` string remapped. The
// document shapes put library ids in folder.catalogSources[].catalogId and in
// Home row source.catalogId; both are covered.
function remapLibrarySources(value, activePrefixes = [], primaryPrefix = '') {
  const walk = (node) => {
    if (Array.isArray(node)) return node.map(walk);
    if (!node || typeof node !== 'object') return node;
    const out = {};
    for (const [key, child] of Object.entries(node)) {
      if ((key === 'catalogId') && typeof child === 'string') out[key] = remapLibraryCatalogId(child, activePrefixes, primaryPrefix);
      else if (key === 'sources' && Array.isArray(child)) {
        out[key] = child.map((entry) => (typeof entry === 'string'
          ? remapLibraryCatalogId(entry, activePrefixes, primaryPrefix)
          : walk(entry)));
      } else out[key] = walk(child);
    }
    return out;
  };
  return walk(value);
}

// Older pushes, imported documents and community exports carry the internal
// routing id inside the catalogue id (optionally with the real source id after
// a comma). Recover the source so reopening and re-pushing upgrades it to the
// manifest-exact contract instead of keeping the internal string. Shared with
// the setup store, which heals a stored document on save.
const LEGACY_CURATED_ID = /^lelibrary-curated-(movie|series)(?:,(lib-[a-z0-9_]+))?$/;

function upgradeCuratedSourceId(catalogId, genre, type) {
  const match = String(catalogId || '').trim().match(LEGACY_CURATED_ID);
  if (!match) return '';
  const raw = match[2] || String(genre || '').trim();
  if (raw.startsWith('lib-')) return raw;
  const { resolveCuratedSourceLabel } = require('./curated-collections.ts');
  const resolved = resolveCuratedSourceLabel(raw, match[1] || type);
  return resolved ? `lib-${resolved}` : '';
}

function companionGatewayLabel(binding = {}) {
  return `${String(binding.label || binding.addonName || binding.catalogId || 'External catalogue').slice(0, 100)} · ${String(binding.catalogId || '').slice(0, 240)}`.slice(0, 160);
}

function isLeLibrarySource(source = {}, manifestId = '') {
  const addonId = String(source.addonId || '').trim();
  return !addonId || addonId === manifestId || addonId === 'community.lelibrary' || addonId === 'community.lelibrary.dev';
}

function cloneSource(source = {}, manifestId = '') {
  const catalogId = sourceCatalogId(source);
  // A saved wizard document can outlive a prod ↔ dev switch. Treat every
  // recognised LeLibrary identity as the addon being installed right now;
  // retaining `community.lelibrary` while only `community.lelibrary.dev` is
  // installed makes Nuvio report “Addon not found” for My Movies/Shows.
  const addonId = isLeLibrarySource(source, manifestId)
    ? manifestId
    : String(source.addonId || '').trim();
  return {
    addonId,
    addonUrl: typeof source.addonUrl === 'string' ? source.addonUrl.trim() : '',
    catalogId,
    type: source.type === 'series' ? 'series' : 'movie',
    genre: typeof source.genre === 'string' ? source.genre : '',
    ...(typeof source.externalSourceId === 'string' && source.externalSourceId.trim()
      ? { externalSourceId: source.externalSourceId.trim() }
      : {}),
  };
}

// Nuvio-native folder sources (TMDB and Trakt) from imported community
// collections. Nuvio resolves them itself, so the push hands them back in
// Nuvio's own shape. Browser documents are untrusted and Nuvio's apps reject
// a whole collections document over one malformed source (kotlinx, typed
// fields), so only the fields and value types Nuvio declares survive.
const TMDB_SOURCE_TYPES = new Set(['LIST', 'COLLECTION', 'COMPANY', 'NETWORK', 'DISCOVER', 'PERSON', 'DIRECTOR']);
const TMDB_TEXT_FILTERS = new Set([
  'withGenres', 'withoutGenres', 'releaseDateGte', 'releaseDateLte', 'withOriginalLanguage',
  'withOriginCountry', 'withKeywords', 'withoutKeywords', 'withCompanies', 'withoutCompanies',
  'withNetworks', 'watchRegion', 'withWatchProviders', 'withoutWatchProviders',
]);
const TMDB_NUMBER_FILTERS = new Set(['voteAverageGte', 'voteAverageLte']);
const TMDB_INTEGER_FILTERS = new Set(['voteCountGte', 'year']);

function positiveId(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 1 ? number : null;
}

function cloneNativeSource(source = {}) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return null;
  const provider = String(source.provider || '').trim().toLowerCase();
  const mediaType = ['tv', 'series'].includes(String(source.mediaType || '').trim().toLowerCase()) ? 'TV' : 'MOVIE';
  const title = String(source.title || '').trim().slice(0, 160);
  const sortBy = String(source.sortBy || '').trim().slice(0, 40);
  if (provider === 'tmdb') {
    const kind = String(source.tmdbSourceType || '').trim().toUpperCase();
    if (!TMDB_SOURCE_TYPES.has(kind)) return null;
    const tmdbId = positiveId(source.tmdbId);
    if (kind !== 'DISCOVER' && tmdbId === null) return null;
    const filters = {};
    const rawFilters = source.filters && typeof source.filters === 'object' && !Array.isArray(source.filters) ? source.filters : {};
    for (const [key, value] of Object.entries(rawFilters)) {
      if (value === null || value === undefined || value === '') continue;
      if (TMDB_TEXT_FILTERS.has(key)) filters[key] = String(value).slice(0, 300);
      else if (TMDB_NUMBER_FILTERS.has(key) && Number.isFinite(Number(value))) filters[key] = Number(value);
      else if (TMDB_INTEGER_FILTERS.has(key) && Number.isFinite(Number(value))) filters[key] = Math.trunc(Number(value));
    }
    return {
      provider: 'tmdb',
      tmdbSourceType: kind,
      tmdbId,
      ...(title ? { title } : {}),
      // Nuvio's own rule: networks are TV, lists and collections are films.
      mediaType: kind === 'NETWORK' ? 'TV' : kind === 'LIST' || kind === 'COLLECTION' ? 'MOVIE' : mediaType,
      ...(sortBy ? { sortBy } : {}),
      filters,
    };
  }
  if (provider === 'trakt') {
    const traktListId = positiveId(source.traktListId);
    if (traktListId === null) return null;
    return {
      provider: 'trakt',
      traktListId,
      ...(title ? { title } : {}),
      mediaType,
      ...(sortBy ? { sortBy } : {}),
      sortHow: String(source.sortHow || '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc',
    };
  }
  return null;
}

function isAnimeSource(source = {}) {
  if (String(source.type || '').toLowerCase() === 'anime') return true;
  const identity = [sourceCatalogId(source), source.title, source.name, source.category, source.provider, source.addonId]
    .filter(Boolean).join(' ').toLowerCase();
  // Imported addons commonly use dotted package ids (for example
  // `org.stremio.anime`) rather than human-readable catalogue names.
  return /(anime|ghibli|kitsu|anilist|myanimelist|animedb)/.test(identity);
}

function isAnimeFolder(folder = {}) {
  return isAnimeSource(folder) || isAnimeSource({
    title: folder.title,
    name: folder.name,
    category: folder.category,
  });
}

function isAnimeCollection(collection = {}) {
  if (isAnimeSource(collection) || isAnimeSource({
    title: collection.title,
    name: collection.name,
    category: collection.category,
  })) return true;
  // A community collection is one selectable unit. If any of its folders is
  // anime, Hide Anime must remove the whole imported collection rather than
  // leaving a half-empty shell behind.
  return (Array.isArray(collection.folders) ? collection.folders : []).some((folder) =>
    isAnimeFolder(folder) || (Array.isArray(folder?.catalogSources) ? folder.catalogSources : []).some(isAnimeSource)
  );
}

// The LeLibrary hub's Movies and Shows tiles use LeLibrary's own artwork, not
// a choice the person made: a setup saved before the current art keeps the old
// cover and no focus GIF in its document, so the current art is applied here,
// for every push and export. Mirrors frontend shared/collection-doc.ts.
const HUB_FOLDER_ART: Record<string, { coverImageUrl: string; focusGifUrl: string }> = {
  'folder-lelibrary-hub-movies': {
    coverImageUrl: '/collection-assets/collections/covers/lelibrary-hub-movies-v3.jpg',
    focusGifUrl: '/collection-assets/collections/gifs/lelibrary-hub-movies-focus-v3.gif',
  },
  'folder-lelibrary-hub-shows': {
    coverImageUrl: '/collection-assets/collections/covers/lelibrary-hub-shows-v3.jpg',
    focusGifUrl: '/collection-assets/collections/gifs/lelibrary-hub-shows-focus-v3.gif',
  },
  'folder-lelibrary-hub-anime': {
    coverImageUrl: '/collection-assets/collections/covers/lelibrary-hub-anime-v3.jpg',
    focusGifUrl: '/collection-assets/collections/gifs/lelibrary-hub-anime-focus-v3.gif',
  },
  'folder-lelibrary-hub-favourites': {
    coverImageUrl: '/collection-assets/collections/covers/lelibrary-hub-favourites-v3.jpg',
    focusGifUrl: '/collection-assets/collections/gifs/lelibrary-hub-favourites-focus-v3.gif',
  },
  'folder-lelibrary-hub-new': {
    coverImageUrl: '/collection-assets/collections/covers/lelibrary-hub-new-v3.jpg',
    focusGifUrl: '/collection-assets/collections/gifs/lelibrary-hub-new-focus-v3.gif',
  },
  'folder-lelibrary-hub-4k': {
    coverImageUrl: '/collection-assets/collections/covers/lelibrary-hub-4k-v3.jpg',
    focusGifUrl: '/collection-assets/collections/gifs/lelibrary-hub-4k-focus-v3.gif',
  },
  'folder-lelibrary-hub-hdr': {
    coverImageUrl: '/collection-assets/collections/covers/lelibrary-hub-hdr-v3.jpg',
    focusGifUrl: '/collection-assets/collections/gifs/lelibrary-hub-hdr-focus-v3.gif',
  },
  'folder-lelibrary-hub-genres': {
    coverImageUrl: '/collection-assets/collections/covers/lelibrary-hub-genres-v3.jpg',
    focusGifUrl: '/collection-assets/collections/gifs/lelibrary-hub-genres-focus-v3.gif',
  },
  'folder-lelibrary-hub-added': {
    coverImageUrl: '/collection-assets/collections/covers/lelibrary-hub-added-v3.jpg',
    focusGifUrl: '/collection-assets/collections/gifs/lelibrary-hub-added-focus-v3.gif',
  },
  'folder-lelibrary-hub-top': {
    coverImageUrl: '/collection-assets/collections/covers/lelibrary-hub-top-v3.jpg',
    focusGifUrl: '/collection-assets/collections/gifs/lelibrary-hub-top-focus-v3.gif',
  },
  'folder-lelibrary-hub-length': {
    coverImageUrl: '/collection-assets/collections/covers/lelibrary-hub-length-v3.jpg',
    focusGifUrl: '/collection-assets/collections/gifs/lelibrary-hub-length-focus-v3.gif',
  },
  'folder-lelibrary-hub-world': {
    coverImageUrl: '/collection-assets/collections/covers/lelibrary-hub-world-v3.jpg',
    focusGifUrl: '/collection-assets/collections/gifs/lelibrary-hub-world-focus-v3.gif',
  },
  'folder-lelibrary-hub-family': {
    coverImageUrl: '/collection-assets/collections/covers/lelibrary-hub-family-v3.jpg',
    focusGifUrl: '/collection-assets/collections/gifs/lelibrary-hub-family-focus-v3.gif',
  },
  'folder-lelibrary-hub-decades': {
    coverImageUrl: '/collection-assets/collections/covers/lelibrary-hub-decades-v3.jpg',
    focusGifUrl: '/collection-assets/collections/gifs/lelibrary-hub-decades-focus-v3.gif',
  },
};

// The Hub's extra folders (My Movies + My Shows narrowed to recent releases,
// one quality, a genre or one shelf: library/quality-filter.ts,
// library/hub-shelves.ts). Hubs saved before they existed get them here, on
// the same provider prefix as their Movies folder, so an old setup picks
// them up on its next push without being edited. Listed in Hub order; each
// source is [kind, variant] (movie + series unless the shelf is films only).
const HUB_ID = 'collection-lelibrary-hub';
const HUB_ORDER = ['folder-lelibrary-hub-movies', 'folder-lelibrary-hub-shows'];
const BOTH = (variant) => [['movies', variant], ['series', variant]];
// The Favourites folder is the one Hub folder whose sources are not built from
// the provider prefix: they are the setup's own personal rows.
const HUB_FAVOURITES_SOURCES = [
  { addonId: '', addonUrl: '', catalogId: 'lelibrary-user-favourites-movie', type: 'movie', genre: '' },
  { addonId: '', addonUrl: '', catalogId: 'lelibrary-user-favourites-series', type: 'series', genre: '' },
];
const HUB_EXTRAS = [
  // The library's own Anime row (`{prefix}-anime`, same item ids as My Anime),
  // so the folder holds exactly what that row holds, absolute numbering and
  // all. Hide anime takes the folder with it.
  { id: 'folder-lelibrary-hub-anime', title: 'Anime', sources: [['anime', '']] },
  // Their own picks (v6.1): the personal rows, filled from their library list.
  // A favourite they no longer hold simply does not appear.
  { id: 'folder-lelibrary-hub-favourites', title: 'Favourites', sources: [], catalogSources: HUB_FAVOURITES_SOURCES },
  { id: 'folder-lelibrary-hub-new', title: 'New Releases', sources: BOTH('new') },
  { id: 'folder-lelibrary-hub-added', title: 'Recently Added', sources: BOTH('added') },
  { id: 'folder-lelibrary-hub-top', title: 'Top Rated', sources: BOTH('top') },
  { id: 'folder-lelibrary-hub-4k', title: '4K', sources: BOTH('4k') },
  { id: 'folder-lelibrary-hub-hdr', title: 'HDR & Dolby Vision', sources: BOTH('hdr') },
  // Saved as two genre-less sources; a push turns them into one tab per genre
  // the library owns enough of (expandHubGenres). Without that step (or with
  // no genre to show) the folder is left out: an empty genre shows nothing.
  { id: 'folder-lelibrary-hub-genres', title: 'Genres', sources: BOTH('genres') },
  // By Decade and World Cinema work like Genres: one tab per decade /
  // language, filled at push time (expandHubTabs).
  { id: 'folder-lelibrary-hub-decades', title: 'By Decade', sources: BOTH('decades') },
  { id: 'folder-lelibrary-hub-world', title: 'World Cinema', sources: BOTH('world') },
  { id: 'folder-lelibrary-hub-family', title: 'Family Friendly', sources: BOTH('family') },
  // Films only: "Short & Sweet" and "Long Watch" tabs.
  { id: 'folder-lelibrary-hub-length', title: 'Short or Long', sources: [['movies', 'short'], ['movies', 'long']] },
];
const HUB_GENRES_ID = 'folder-lelibrary-hub-genres';
const HUB_WORLD_ID = 'folder-lelibrary-hub-world';
const HUB_DECADES_ID = 'folder-lelibrary-hub-decades';
// Folders filled per library at push time: left out until a push gave them
// at least one tab.
const HUB_TABBED = new Set([HUB_GENRES_ID, HUB_WORLD_ID, HUB_DECADES_ID]);
// Folders that read stored TMDB facts / library rows from the database:
// left out without it (their rows are never declared).
const HUB_NEEDS_FACTS = new Set([
  'folder-lelibrary-hub-new', 'folder-lelibrary-hub-added', 'folder-lelibrary-hub-top',
  // Favourites are their library rows, narrowed: no database, no rows.
  'folder-lelibrary-hub-favourites',
  HUB_DECADES_ID, HUB_WORLD_ID, 'folder-lelibrary-hub-family', 'folder-lelibrary-hub-length',
]);
// A genre gets a tab once the library owns this many of its titles; a small
// library falls back to a lower bar so the folder is not empty for it.
const GENRE_TAB_MIN = 10;
const GENRE_TAB_FALLBACK_MIN = 3;
const GENRE_TAB_MAX = 40;

// The Hub's Genres folder for one library, from ownedGenreCounts (most owned
// first, movies and shows mixed). Pure: the push supplies the counts.
function expandHubGenres(collections, counts) {
  const list = Array.isArray(counts) ? counts : [];
  let picked = list.filter((entry) => entry.count >= GENRE_TAB_MIN);
  if (picked.length < 3) picked = list.filter((entry) => entry.count >= GENRE_TAB_FALLBACK_MIN);
  picked = picked.slice(0, GENRE_TAB_MAX);
  return (Array.isArray(collections) ? collections : []).map((raw) => {
    const collection = withHubExtras(raw);
    if (!collection || collection.id !== HUB_ID || !Array.isArray(collection.folders)) return raw;
    return {
      ...collection,
      folders: collection.folders.map((folder) => {
        if (folder?.id !== HUB_GENRES_ID) return folder;
        const prefix = (String(folder.catalogSources?.[0]?.catalogId || '').match(/^([a-z]+)-(?:movies|series)-genres$/) || [])[1];
        if (!prefix) return folder;
        return {
          ...folder,
          catalogSources: picked.map((entry) => ({
            addonId: '', addonUrl: '', catalogId: `${prefix}-${entry.kind}-genres`,
            type: entry.kind === 'movies' ? 'movie' : 'series', genre: entry.name,
          })),
        };
      }),
    };
  });
}

// World Cinema: a language gets a tab once the library owns this many of its
// titles of one kind (smaller than Genres: languages split a library more
// finely); a small library falls back to a lower bar.
const WORLD_TAB_MIN = 5;
const WORLD_TAB_FALLBACK_MIN = 2;
const WORLD_TAB_MAX = 30;
// By Decade: the same bars; at most 7 decades x 2 kinds.
const DECADE_TAB_MIN = 5;
const DECADE_TAB_FALLBACK_MIN = 2;
const DECADE_TAB_MAX = 14;

function pickTabs(list, min, fallbackMin, max) {
  const all = Array.isArray(list) ? list : [];
  let picked = all.filter((entry) => entry.count >= min);
  if (picked.length < 3) picked = all.filter((entry) => entry.count >= fallbackMin);
  return picked.slice(0, max);
}

// The Hub's World Cinema and By Decade folders for one library, from
// hub-shelves ownedTabCounts (already in tab order). Pure: the push supplies
// the counts. A folder with no tab stays genre-less and is left out.
function expandHubTabs(collections, tabs) {
  const chosen = {
    [HUB_WORLD_ID]: { variant: 'world', entries: pickTabs(tabs?.world, WORLD_TAB_MIN, WORLD_TAB_FALLBACK_MIN, WORLD_TAB_MAX) },
    [HUB_DECADES_ID]: { variant: 'decades', entries: pickTabs(tabs?.decades, DECADE_TAB_MIN, DECADE_TAB_FALLBACK_MIN, DECADE_TAB_MAX) },
  };
  return (Array.isArray(collections) ? collections : []).map((raw) => {
    const collection = withHubExtras(raw);
    if (!collection || collection.id !== HUB_ID || !Array.isArray(collection.folders)) return raw;
    return {
      ...collection,
      folders: collection.folders.map((folder) => {
        const plan = chosen[folder?.id];
        if (!plan) return folder;
        const pattern = new RegExp(`^([a-z]+)-(?:movies|series)-${plan.variant}$`);
        const prefix = (String(folder.catalogSources?.[0]?.catalogId || '').match(pattern) || [])[1];
        if (!prefix) return folder;
        return {
          ...folder,
          catalogSources: plan.entries.map((entry) => ({
            addonId: '', addonUrl: '', catalogId: `${prefix}-${entry.kind}-${plan.variant}`,
            type: entry.kind === 'movies' ? 'movie' : 'series', genre: entry.name,
          })),
        };
      }),
    };
  });
}

function withHubExtras(collection) {
  if (!collection || collection.id !== HUB_ID || !Array.isArray(collection.folders)) return collection;
  const movies = collection.folders.find((folder) => folder?.id === 'folder-lelibrary-hub-movies');
  const sourceId = String(movies?.catalogSources?.[0]?.catalogId || '');
  const prefix = (sourceId.match(/^([a-z]+)-movies$/) || [])[1];
  if (!prefix) return collection;
  const have = new Set(collection.folders.map((folder) => folder?.id));
  if (HUB_EXTRAS.every((extra) => have.has(extra.id))) return collection;
  const folders = [...collection.folders];
  const order = [...HUB_ORDER, ...HUB_EXTRAS.map((extra) => extra.id)];
  for (const extra of HUB_EXTRAS) {
    if (have.has(extra.id)) continue;
    const art = HUB_FOLDER_ART[extra.id];
    const folder = {
      id: extra.id,
      title: extra.title,
      tileShape: movies.tileShape || 'LANDSCAPE',
      hideTitle: false,
      focusGifEnabled: true,
      // Like Movies and Shows: the folder's own cover is its backdrop.
      ...(art ? {
        coverImageUrl: art.coverImageUrl,
        heroBackdropUrl: art.coverImageUrl,
        focusGifUrl: art.focusGifUrl,
      } : {}),
      catalogSources: Array.isArray((extra as { catalogSources?: unknown[] }).catalogSources)
        ? (extra as { catalogSources: Record<string, unknown>[] }).catalogSources.map((source) => ({ ...source }))
        : extra.sources.map(([kind, variant]) => (
          { addonId: '', addonUrl: '', catalogId: `${prefix}-${kind}${variant ? `-${variant}` : ''}`, type: kind === 'movies' ? 'movie' : 'series', genre: '' }
        )),
    };
    // In its Hub place: right after the nearest Hub folder that comes before
    // it (New Releases after Shows, 4K after New Releases...), else last.
    // Folders the person moved or added keep their places.
    let at = -1;
    for (const id of order.slice(0, order.indexOf(extra.id)).reverse()) {
      at = folders.findIndex((f) => f?.id === id);
      if (at >= 0) break;
    }
    if (at >= 0) folders.splice(at + 1, 0, folder);
    else folders.push(folder);
  }
  return { ...collection, folders };
}

// `generatedArt` maps folder id -> cover parts (TMDB poster/backdrop/logo paths
// from the folder's own catalogue, see generated-covers.ts collectGeneratedArt).
// Only folders without hand-made art use it; folders with art keep their URLs.
// `libraryFacts`: whether this install keeps TMDB facts in the library
// database (the indexed engine). New Releases and the Hub shelves need them;
// without them their rows are never declared, so those Hub folders are left
// out. Default: ask the engine.
function compileCollectionPlan({ collections = [], homeRows = [], sources = [], externalSources = [], manifestId = '', integration = 'nuvio', hideAnime = false, generatedArt = null, libraryFacts = null } = {}) {
  const factsOn = typeof libraryFacts === 'boolean' ? libraryFacts : (() => {
    try { return require('../library/engine.ts').isIndexed(); } catch { return false; }
  })();
  const safeCollections = Array.isArray(collections) ? collections : [];
  const safeHomeRows = Array.isArray(homeRows) ? homeRows : [];
  // LeLibrary Collections is a native collection, not a Home row. It is always
  // at the very bottom of the collections list. Previously it was toggled via
  // a pseudo Home row (catalogId torbox-collections) - that row is now removed
  // from the Home UI and filtered here. For backward compatibility, an existing
  // stored home row with torbox-collections still controls the toggle, but when
  // absent the franchise is disabled. It is an opt-in Quick Pack, never an
  // implicit collection added just because a user imported another setup.
  const nativeFranchiseRowFromHome = safeHomeRows
    .map((row, index) => ({
      row,
      index,
      catalogId: sourceCatalogId(row?.source || {}),
      order: Number.isFinite(Number(row?.order)) ? Number(row.order) : index,
    }))
    .filter(({ catalogId }) => catalogId === 'torbox-collections')
    .sort((a, b) => a.order - b.order)[0] || null;
  const nativeFranchiseRow = nativeFranchiseRowFromHome || { row: { enabled: false }, order: Number.MAX_SAFE_INTEGER };
  const libraryIds = new Set();
  const folderLibraryIds = new Set();
  const homeLibraryIds = new Set();
  const selectedCatalogIds = new Set();
  const externalAddons = new Map();
  const importedTypes = new Set();
  const warnings = [];
  const importedDefinitions = new Map();
  // Personal list rows (lelibrary-user-*, v6) picked as Home rows or used in
  // folders: the manifest declares exactly these (when the setup has the
  // service), so a Nuvio folder can point at the row id directly.
  const userListRows = new Map();
  const companionDefinitions = new Map();
  const usedCompanionDefinitions = new Map();
  for (const source of Array.isArray(sources) ? sources : []) {
    try {
      const normalized = require('../import-sources/definition.ts').normalizeImportedSourceDefinition(source);
      importedDefinitions.set(normalized.id, normalized);
    } catch {
      warnings.push('An invalid imported source definition was ignored.');
    }
  }
  for (const binding of Array.isArray(externalSources) ? externalSources : []) {
    const id = String(binding?.id || '').trim();
    if (!/^ext_[a-f0-9]{64}$/.test(id) || binding?.resolution !== 'companion') continue;
    companionDefinitions.set(id, binding);
  }

  function visit(source, placement = 'folder', title = '') {
    const normalized = cloneSource(source, manifestId);
    if (!normalized.catalogId) return normalized;
    // Older hosted exports persisted the compact private reference inside the
    // catalogue id. Recover it before validation so reopening and re-pushing
    // an old setup upgrades it to the exact manifest-id + genre contract.
    const legacyPrivateRef = normalized.catalogId.match(/^lelibrary-import-(movie|series),(imp_[a-f0-9]{64})$/);
    if (legacyPrivateRef && isLeLibrarySource(source, manifestId)) {
      normalized.catalogId = legacyPrivateRef[2];
      normalized.type = legacyPrivateRef[1];
    }
    const legacyCuratedRef = normalized.catalogId.match(LEGACY_CURATED_ID);
    if (legacyCuratedRef && isLeLibrarySource(source, manifestId)) {
      const recovered = upgradeCuratedSourceId(normalized.catalogId, normalized.genre, normalized.type);
      if (recovered) {
        normalized.catalogId = recovered;
        const { getSourceDefinition } = require('./catalog-source-registry.ts');
        const definition = getSourceDefinition(recovered.slice(4));
        if (definition) normalized.type = definition.type === 'series' ? 'series' : 'movie';
      }
    }
    if (hideAnime && isAnimeSource(source)) return { ...normalized, catalogId: '' };
    const own = isLeLibrarySource(source, manifestId);
    if (placement === 'home' && own) selectedCatalogIds.add(normalized.catalogId);
    // The setup's own Favourites rows (v6.1): personal like the list rows
    // below, but filled from their library instead of an outside service, so
    // they need no service to be connected.
    const favourites = /^lelibrary-user-favourites-(movie|series)$/.exec(normalized.catalogId);
    if (own && favourites) {
      const type = favourites[1] === 'movie' ? 'movie' : 'series';
      normalized.type = type;
      const known = userListRows.get(normalized.catalogId);
      userListRows.set(normalized.catalogId, {
        catalogId: normalized.catalogId,
        type,
        title: 'Favourites',
        home: Boolean(known?.home) || placement === 'home',
        folder: Boolean(known?.folder) || placement === 'folder',
      });
    } else if (own && /^lelibrary-user-/.test(normalized.catalogId)) {
      const { parseUserListId } = require('../user-lists/rows.ts');
      const ref = parseUserListId(normalized.catalogId);
      if (!ref) {
        warnings.push('An unknown personal list row was ignored.');
        return { ...normalized, catalogId: '' };
      }
      normalized.type = ref.type;
      const known = userListRows.get(normalized.catalogId);
      const label = String(title || source.title || source.name || '').trim().slice(0, 80);
      userListRows.set(normalized.catalogId, {
        catalogId: normalized.catalogId,
        type: ref.type,
        title: known?.title || label,
        home: Boolean(known?.home) || placement === 'home',
        folder: Boolean(known?.folder) || placement === 'folder',
      });
    }
    if (normalized.catalogId.startsWith('lib-') && isLeLibrarySource(source, manifestId)) {
      const libraryId = normalized.catalogId.slice(4);
      libraryIds.add(libraryId);
      if (placement === 'home') homeLibraryIds.add(libraryId);
      else folderLibraryIds.add(libraryId);
      // Nuvio folders share one compact catalogue per media type. The manifest
      // advertises that exact id and nothing else, so the folder source's
      // catalogue id MUST be it: Nuvio resolves a folder source against the
      // installed manifest, and a comma-suffixed internal id is shown raw and
      // only loads through a client-side fallback. The original source travels
      // in `genre`, which Nuvio renders on the folder tab and the catalogue
      // handler resolves back through the shared label index. This keeps a
      // 90-folder setup to two addon catalogues without a mobile Nuvio crash
      // from an oversized manifest.
      if (placement === 'folder' && integration === 'nuvio') {
        const { curatedFolderLabel } = require('./curated-collections.ts');
        const { getSourceDefinition } = require('./catalog-source-registry.ts');
        const definition = getSourceDefinition(libraryId);
        if (definition) normalized.type = definition.type === 'series' ? 'series' : 'movie';
        normalized.catalogId = `lelibrary-curated-${normalized.type}`;
        normalized.genre = (curatedFolderLabel(`lib-${libraryId}`, normalized.type) || `lib-${libraryId}`).slice(0, 160);
      }
    }
    if (normalized.catalogId.startsWith('imp_') && own) {
      const definition = importedDefinitions.get(normalized.catalogId);
      if (!definition || definition.mediaType !== normalized.type) {
        warnings.push('A missing or mismatched private imported source reference was ignored.');
        normalized.catalogId = '';
        return normalized;
      }
      // Phase 1 reconstructs Nuvio's native folders exactly. Stremio has no
      // folder equivalent, so do not advertise a misleading flat Home row.
      if (integration !== 'nuvio' || placement !== 'folder') {
        warnings.push('Private imported sources are currently available in Nuvio folders only.');
        normalized.catalogId = '';
        return normalized;
      }
      importedTypes.add(normalized.type);
      // Nuvio resolves a folder source against the installed manifest before
      // applying extras. A comma-suffixed internal id is therefore shown as a
      // raw name and never reaches the addon. Keep the manifest catalogue id
      // exact and carry a human-readable genre: Nuvio renders each folder
      // source tab as "<catalog name> · <genre>", so an opaque imp_* hash
      // would be visible in the UI. The server resolves the human label back
      // to the signed definition (hashes remain accepted for old pushes).
      normalized.catalogId = `lelibrary-import-${normalized.type}`;
      normalized.genre = String(definition.label || definition.id).slice(0, 160);
    }
    if (normalized.externalSourceId) {
      const binding = companionDefinitions.get(normalized.externalSourceId);
      const exact = binding
        && String(binding.addonId || '') === normalized.addonId
        && String(binding.catalogId || '') === normalized.catalogId
        && String(binding.mediaType || '') === normalized.type
        && String(binding.genre || '') === normalized.genre;
      if (!exact) {
        warnings.push('A missing or mismatched companion addon reference was ignored.');
        normalized.catalogId = '';
        return normalized;
      }
      if (typeof binding.manifestUrl === 'string' && binding.manifestUrl) {
        externalAddons.set(`${normalized.addonId}\u0000${binding.manifestUrl}`, { addonId: normalized.addonId, addonUrl: binding.manifestUrl });
      }
      importedTypes.add(normalized.type);
      usedCompanionDefinitions.set(binding.id, {
        ...binding,
        gatewayLabel: companionGatewayLabel(binding),
      });
    }
    if (!isLeLibrarySource(source, manifestId) && normalized.addonId && normalized.addonUrl) {
      externalAddons.set(`${normalized.addonId}\u0000${normalized.addonUrl}`, { addonId: normalized.addonId, addonUrl: normalized.addonUrl });
    }
    return normalized;
  }

  function warnOnce(message) {
    if (!warnings.includes(message)) warnings.push(message);
  }

  function nativeSourcesOf(folder) {
    const raw = Array.isArray(folder?.nativeSources) ? folder.nativeSources : [];
    if (integration !== 'nuvio') {
      if (raw.length) warnOnce('TMDB and Trakt folder sources are available in Nuvio folders only.');
      return [];
    }
    const kept = raw.map(cloneNativeSource).filter(Boolean);
    if (kept.length < raw.length) warnOnce('A TMDB or Trakt folder source Nuvio cannot read was ignored.');
    return kept;
  }

  const normalizedHomeRows = safeHomeRows.map((row, index) => ({
    ...row,
    enabled: row?.enabled !== false,
    order: Number.isFinite(Number(row?.order)) ? Number(row.order) : index,
    source: visit(row?.source || {}, 'home', row?.title || ''),
  // `torbox-collections` is the backing catalogue for native Nuvio folders.
  // It returns every franchise film, so exposing it on Home flattens a proper
  // folder collection into one misleading film row.
  })).filter((row) => row.source.catalogId && !(integration === 'nuvio' && row.source.catalogId === 'torbox-collections'));

  const normalizedCollections = safeCollections.map((original, ci) => {
    // The whole-collection drop is for imported community collections (one
    // selectable unit: a half-empty shell is worse than none). The Hub is
    // LeLibrary's own collection: Hide Anime strips its Anime folder below
    // and keeps Movies, Shows, 4K and the rest.
    if (hideAnime && original?.id !== 'collection-lelibrary-hub' && isAnimeCollection(original)) return null;
    const collection = withHubExtras(original);
    return ({
    ...collection,
    folders: (Array.isArray(collection?.folders) ? collection.folders : []).map((folder, fi) => {
      if (hideAnime && isAnimeFolder(folder)) return null;
      // Genres, World Cinema and By Decade only go out once a push has filled
      // in their tabs.
      if (HUB_TABBED.has(folder?.id) && !(Array.isArray(folder.catalogSources) && folder.catalogSources.some((source) => String(source?.genre || '').trim()))) return null;
      // New Releases and the shelves read stored TMDB facts: only with the
      // library database.
      if (HUB_NEEDS_FACTS.has(folder?.id) && !factsOn) return null;
      const hubArt = HUB_FOLDER_ART[String(folder?.id || '')];
      const folderId = folder?.id || `folder-${ci}-${fi}`;
      const merged = { ...folder, ...(hubArt ? { ...hubArt, focusGifEnabled: true } : {}) };
      const parts = generatedArt && typeof generatedArt === 'object' ? generatedArt[folderId] : null;
      const generated = parts && !require('./generated-covers.ts').folderHasArt(merged)
        ? require('./generated-covers.ts').generatedFolderArtwork(merged, parts)
        : {};
      return ({
      ...merged,
      ...generated,
      id: folderId,
      catalogSources: (Array.isArray(folder?.catalogSources) ? folder.catalogSources : [])
        .map((source) => visit(source, 'folder'))
        // A flat torbox-collections source exposes every owned franchise film
        // as one list. Franchise navigation is only supported by Nuvio's
        // native generated collection, never by a configurable folder.
        .filter((source) => source.catalogId && !(integration === 'nuvio' && source.catalogId === 'torbox-collections')),
      // Only Nuvio can load TMDB / Trakt sources; anywhere else they are left out.
      nativeSources: nativeSourcesOf(folder),
    });
    }).filter((folder) => folder && (!hideAnime || folder.catalogSources.length || folder.nativeSources.length) && !(folder?._import && folder.enabled === false)),
  });
  }).filter((collection) => collection && (collection.folders.length > 0 || !collection?._import));

  return {
    collections: normalizedCollections,
    homeRows: normalizedHomeRows.sort((a, b) => a.order - b.order),
    libraryIds: [...libraryIds],
    folderLibraryIds: [...folderLibraryIds],
    homeLibraryIds: [...homeLibraryIds],
    selectedCatalogIds: [...selectedCatalogIds],
    externalAddons: [...externalAddons.values()],
    importedTypes: [...importedTypes].sort(),
    externalBindings: [...usedCompanionDefinitions.values()],
    userListRows: [...userListRows.values()],
    warnings,
    nativeFranchiseCollection: nativeFranchiseRow && {
      enabled: nativeFranchiseRow.row?.enabled !== false,
      order: nativeFranchiseRow.order,
      // Its place among the Collections page's collections (Nuvio Home puts
      // collections first). Absent (older setups) = first.
      slot: Number.isFinite(Number(nativeFranchiseRow.row?.collectionSlot)) && nativeFranchiseRow.row?.collectionSlot !== null
        ? Math.max(0, Math.floor(Number(nativeFranchiseRow.row.collectionSlot)))
        : null,
      // Renaming its Home row renames the collection: both Nuvio apps show a
      // collection's own title, never a Home custom title.
      title: nativeFranchiseRow.row?.customTitle === true && String(nativeFranchiseRow.row?.title || '').trim()
        ? String(nativeFranchiseRow.row.title).trim().slice(0, 80)
        : null,
    },
  };
}

export interface CollectionPlanApi {
  compileCollectionPlan: any;
  franchiseCollectionsEnabled: (config?: Record<string, unknown>) => boolean;
  cloneNativeSource: any;
  upgradeCuratedSourceId: any;
  isLeLibrarySource: any;
  isAnimeSource: any;
  sourceCatalogId: any;
  libraryCatalogPrefix: any;
  remapLibrarySources: any;
  companionGatewayLabel: any;
  withHubExtras: any;
  expandHubGenres: any;
  expandHubTabs: any;
}

module.exports = { compileCollectionPlan, franchiseCollectionsEnabled, cloneNativeSource, upgradeCuratedSourceId, isLeLibrarySource, isAnimeSource, sourceCatalogId, libraryCatalogPrefix, remapLibrarySources, companionGatewayLabel, withHubExtras, expandHubGenres, expandHubTabs } satisfies CollectionPlanApi;
