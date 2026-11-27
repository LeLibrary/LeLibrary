import { describe, expect, it } from 'vitest';
import { collectionBackdrop,
  DISCOVERY_ROWS,
  HUB_COLLECTION_ID,
  HUB_MOVIES_FOLDER_ID,
  HUB_SHOWS_FOLDER_ID,
  absoluteUrl,
  collectionDefault,
  folderDefault,
  friendlyCatalogName,
  homeCategoryRank,
  homeRowFromSource,
  hubCollection,
  hubPrefix,
  nativeLibraryRows,
  LIBRARY_GENRES,
  YOUR_GENRES_GROUP,
  normalizeHomeOrder,
  normalizeTileShape,
  normalizeViewMode,
  orderCollections,
  ownedFranchiseMarker,
  sourceAddonLabel,
  sourceKey,
  type CollectionDoc,
} from '@/features/setup/shared/collection-doc';

describe('collection document', () => {
  it('builds blank collections and folders with the starter source', () => {
    const collection = collectionDefault();
    expect(collection.title).toBe('My Collection');
    expect(collection.tileShape).toBe('LANDSCAPE');
    expect(collection.viewMode).toBe('TABBED_GRID');
    expect(collection.folders).toEqual([]);
    const folder = folderDefault();
    expect(folder.catalogSources).toEqual([
      { addonId: '', addonUrl: '', catalogId: 'lib-genre_action_movies', type: 'movie', genre: '' },
    ]);
  });

  it('normalizes shapes and view modes to known values', () => {
    expect(normalizeTileShape('PORTRAIT')).toBe('PORTRAIT');
    expect(normalizeTileShape('landscape')).toBe('LANDSCAPE');
    expect(normalizeTileShape(undefined)).toBe('LANDSCAPE');
    expect(normalizeViewMode('FOLLOW_LAYOUT')).toBe('FOLLOW_LAYOUT');
    expect(normalizeViewMode('grid')).toBe('TABBED_GRID');
  });

  it('names catalogues without a registry entry', () => {
    expect(friendlyCatalogName('lib-genre_action_movies')).toBe('Genre Action Movies');
    expect(friendlyCatalogName('imp_0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef')).toBe('Private imported source');
    expect(friendlyCatalogName('')).toBe('Catalogue');
  });

  it('keys a source by addon, catalogue and type', () => {
    expect(sourceKey({ addonId: '', catalogId: 'lib-genre_action_movies', type: 'movie' }))
      .toBe('lelibrary:lib-genre_action_movies:movie');
  });

  it('maps providers to native prefixes with torbox preferred', () => {
    expect(hubPrefix('torbox,realdebrid')).toBe('torbox');
    expect(hubPrefix('realdebrid')).toBe('rd');
    expect(hubPrefix('alldebrid')).toBe('ad');
    expect(hubPrefix('premiumize')).toBe('pm');
    expect(hubPrefix('debridlink')).toBe('dl');
    expect(hubPrefix('offcloud')).toBe('oc');
    expect(hubPrefix('realdebrid,premiumize')).toBe('rd');
    expect(hubPrefix('')).toBe(null);
  });

  it('builds the Hub with fixed ids and absolute artwork', () => {
    const hub = hubCollection('torbox', 'https://example.test');
    expect(hub.id).toBe(HUB_COLLECTION_ID);
    expect(hub.folders.map((folder) => folder.id)).toEqual([HUB_MOVIES_FOLDER_ID, HUB_SHOWS_FOLDER_ID, 'folder-lelibrary-hub-anime',
      'folder-lelibrary-hub-favourites', 'folder-lelibrary-hub-new',
      'folder-lelibrary-hub-added', 'folder-lelibrary-hub-top', 'folder-lelibrary-hub-4k', 'folder-lelibrary-hub-hdr', 'folder-lelibrary-hub-genres',
      'folder-lelibrary-hub-decades', 'folder-lelibrary-hub-world', 'folder-lelibrary-hub-family', 'folder-lelibrary-hub-length']);
    const byId = Object.fromEntries(hub.folders.map((folder) => [folder.id, folder]));
    // Anime is the library's own row, not a shelf: one source, no variant.
    expect(byId['folder-lelibrary-hub-anime']!.catalogSources.map((s) => `${s.type}:${s.catalogId}`)).toEqual(['series:torbox-anime']);
    // Genres is filled per library at push time; saved, it holds the two by-genre catalogues.
    expect(byId['folder-lelibrary-hub-genres']!.catalogSources.map((s) => s.catalogId)).toEqual(['torbox-movies-genres', 'torbox-series-genres']);
    // v6 shelves: titles, sources (Short or Long is films only), own cover as backdrop.
    expect(hub.folders.slice(5, 7).map((f) => f.title)).toEqual(['Recently Added', 'Top Rated']);
    expect(hub.folders.slice(10).map((f) => f.title)).toEqual(['By Decade', 'World Cinema', 'Family Friendly', 'Short or Long']);
    expect(byId['folder-lelibrary-hub-added']!.catalogSources.map((s) => `${s.type}:${s.catalogId}`)).toEqual(['movie:torbox-movies-added', 'series:torbox-series-added']);
    expect(byId['folder-lelibrary-hub-world']!.catalogSources.map((s) => `${s.catalogId}:${s.genre}`)).toEqual(['torbox-movies-world:', 'torbox-series-world:']);
    expect(byId['folder-lelibrary-hub-length']!.catalogSources.map((s) => `${s.type}:${s.catalogId}`)).toEqual(['movie:torbox-movies-short', 'movie:torbox-movies-long']);
    for (const name of ['added', 'top', 'decades', 'world', 'family', 'length']) {
      const folder = byId[`folder-lelibrary-hub-${name}`]!;
      expect(folder.coverImageUrl).toBe(`https://example.test/collection-assets/collections/covers/lelibrary-hub-${name}-v3.jpg`);
      expect(folder.heroBackdropUrl).toBe(folder.coverImageUrl);
    }
    expect(byId['folder-lelibrary-hub-new']!.title).toBe('New Releases');
    expect(byId['folder-lelibrary-hub-new']!.catalogSources.map((source) => source.catalogId)).toEqual(['torbox-movies-new', 'torbox-series-new']);
    expect(byId['folder-lelibrary-hub-new']!.coverImageUrl).toBe('https://example.test/collection-assets/collections/covers/lelibrary-hub-new-v3.jpg');
    expect(byId['folder-lelibrary-hub-new']!.heroBackdropUrl).toBe(byId['folder-lelibrary-hub-new']!.coverImageUrl);
    expect(byId['folder-lelibrary-hub-4k']!.catalogSources.map((source) => source.catalogId)).toEqual(['torbox-movies-4k', 'torbox-series-4k']);
    expect(byId['folder-lelibrary-hub-hdr']!.catalogSources.map((source) => source.catalogId)).toEqual(['torbox-movies-hdr', 'torbox-series-hdr']);
    expect(byId['folder-lelibrary-hub-anime']!.coverImageUrl).toBe('https://example.test/collection-assets/collections/covers/lelibrary-hub-anime-v3.jpg');
    expect(hub.folders[0]?.catalogSources).toEqual([
      { addonId: '', addonUrl: '', catalogId: 'torbox-movies', type: 'movie', genre: '' },
    ]);
    expect(hub.folders[1]?.catalogSources[0]?.catalogId).toBe('torbox-series');
    for (const url of [hub.backdropUrl, hub.folders[0]?.coverImageUrl ?? '']) {
      expect(url.startsWith('https://example.test/collection-assets/')).toBe(true);
    }
  });

  it('keeps the order the setup chose, Hub included (it moves like any collection)', () => {
    const a = collectionDefault('A');
    const b = collectionDefault('B');
    const hub = hubCollection('rd', 'https://example.test');
    expect(orderCollections([hub, a, b]).map((collection: CollectionDoc) => collection.id)).toEqual([hub.id, a.id, b.id]);
    expect(orderCollections([a, hub, b]).map((collection) => collection.id)).toEqual([a.id, hub.id, b.id]);
  });

  it('every collection has a backdrop: its own, else its first folder art', () => {
    const plain = { ...collectionDefault('A'), backdropUrl: '' };
    expect(collectionBackdrop(plain)).toBe('');
    const withArt = { ...plain, folders: [{ ...plain.folders[0]!, heroBackdropUrl: '', coverImageUrl: 'https://x.test/cover.jpg' }] };
    expect(collectionBackdrop(withArt)).toBe('https://x.test/cover.jpg');
    expect(collectionBackdrop({ ...withArt, backdropUrl: 'https://x.test/own.jpg' })).toBe('https://x.test/own.jpg');
  });

  it('absolutizes artwork urls and drops blanks', () => {
    expect(absoluteUrl('https://example.test', '/x/y.png')).toBe('https://example.test/x/y.png');
    expect(absoluteUrl('https://example.test', '  ')).toBe('');
  });
});

describe('home rows', () => {
  it('builds native and discovery browser rows', () => {
    expect(nativeLibraryRows(null, 'nuvio')).toEqual(nativeLibraryRows('torbox', 'nuvio'));
    const native = nativeLibraryRows('torbox', 'nuvio');
    const owned = (rows: typeof native) => rows.filter((row) => !/^Your /.test(row.category)).map((row) => row.catalogId);
    expect(owned(native)).toEqual(['torbox-movies', 'torbox-series', 'torbox-anime', 'lelibrary-user-favourites-movie', 'lelibrary-user-favourites-series', 'torbox-movies-new', 'torbox-series-new', 'torbox-movies-added', 'torbox-series-added', 'torbox-movies-top', 'torbox-series-top', 'torbox-movies-short', 'torbox-movies-long', 'torbox-movies-family', 'torbox-series-family', 'torbox-movies-4k', 'torbox-series-4k', 'torbox-movies-hdr', 'torbox-series-hdr']);
    const stremio = nativeLibraryRows('rd', 'stremio');
    expect(owned(stremio)).toEqual(['rd-movies', 'rd-series', 'rd-anime', 'lelibrary-user-favourites-movie', 'lelibrary-user-favourites-series', 'rd-movies-new', 'rd-series-new', 'rd-movies-added', 'rd-series-added', 'rd-movies-top', 'rd-series-top', 'rd-movies-short', 'rd-movies-long', 'rd-movies-family', 'rd-series-family', 'rd-movies-4k', 'rd-series-4k', 'rd-movies-hdr', 'rd-series-hdr', 'torbox-collections']);
    // Hub shelf rows: LeLibrary group, off Home unless picked.
    const shelf = native.filter((row) => /^torbox-(movies|series)-(added|top|short|long|family)$/.test(row.catalogId));
    expect(shelf.map((row) => row.name)).toEqual(['Recently Added Movies', 'Recently Added Shows', 'Top Rated Movies', 'Top Rated Shows', 'Short & Sweet', 'Long Watch', 'Family Movies', 'Family Shows']);
    expect(shelf.every((row) => row.category === 'LeLibrary' && row.defaultHome === false)).toBe(true);
    // New Releases rows sit in the LeLibrary group and stay off Home unless picked.
    const fresh = native.filter((row) => /-new$/.test(row.catalogId));
    expect(fresh.map((row) => [row.name, row.type, row.category, row.defaultHome])).toEqual([
      ['New Movies', 'movie', 'LeLibrary', false], ['New & Returning Shows', 'series', 'LeLibrary', false],
    ]);
    // Your genres: one row per kind TMDB has the genre for, on the same prefix.
    const genres = native.filter((row) => /^Your /.test(row.category));
    expect(new Set(genres.map((row) => row.category))).toEqual(new Set([YOUR_GENRES_GROUP, 'Your themes', 'Your world cinema']));
    expect(genres).toHaveLength(LIBRARY_GENRES.filter((g) => g.movie).length + LIBRARY_GENRES.filter((g) => g.tv).length);
    expect(genres.map((row) => row.catalogId)).toContain('torbox-movies-g-horror');
    expect(genres.map((row) => row.catalogId)).not.toContain('torbox-series-g-horror');
    expect(genres.find((row) => row.catalogId === 'torbox-series-g-comedy')?.name).toBe('Your Comedy Shows');
    expect(genres.every((row) => row.defaultHome === false)).toBe(true);
    expect(DISCOVERY_ROWS.map((row) => row.catalogId)).toEqual([
      'torbox-trending-movies', 'torbox-trending-series', 'torbox-popular-movies', 'torbox-popular-series',
    ]);
  });

  it('builds rows from browser sources', () => {
    const row = homeRowFromSource(
      { id: 'x', catalogId: 'lib-genre_action_movies', name: 'Action', type: 'movie', category: 'LeLibrary', addonId: '' },
      3,
    );
    expect(row.title).toBe('Action');
    expect(row.source).toEqual({
      kind: 'catalog', id: 'lib-genre_action_movies', catalogId: 'lib-genre_action_movies',
      type: 'movie', addonId: '', addonUrl: '',
    });
    expect(row).toMatchObject({ enabled: true, limit: 20, order: 3, customTitle: false });
  });

  it('keeps an imported addon name and never shows the raw manifest id', () => {
    const source = {
      id: 'import-com.mdblist.trending-movies-movie-trending-movies-movie',
      catalogId: 'trending-movies-movie', name: 'Trending Movies', type: 'movie' as const,
      category: 'Imported · MDBList', addonId: 'com.mdblist.trending-movies',
      addonUrl: 'https://mdblist.com/addon/x/manifest.json', addonName: 'MDBList',
    };
    const row = homeRowFromSource(source, 0);
    expect(row.source.addonName).toBe('MDBList');
    expect(sourceAddonLabel(row.source)).toBe('MDBList');
    // A row imported before names were saved falls back to the addon's host.
    expect(sourceAddonLabel({ addonId: 'com.mdblist.trending-movies', addonUrl: 'https://www.mdblist.com/addon/x/manifest.json' })).toBe('mdblist.com');
    expect(sourceAddonLabel({ addonId: 'com.example.addon', addonUrl: '' })).toBe('Imported addon');
    // LeLibrary's own rows keep their label.
    expect(sourceAddonLabel({ addonId: '', addonUrl: '' })).toBe('LeLibrary');
  });

  it('strips franchise rows for nuvio and reorders', () => {
    const marker = ownedFranchiseMarker(0);
    const rows = [
      homeRowFromSource({ id: 'a', catalogId: 'lib-x', name: 'X', type: 'movie', category: 'Other', addonId: '' }, 0),
      { ...homeRowFromSource({ id: 'b', catalogId: 'torbox-collections', name: 'Franchise', type: 'movie', category: 'LeLibrary', addonId: '' }, 1) },
      marker,
    ];
    const nuvio = normalizeHomeOrder(rows, 'nuvio');
    expect(nuvio.map((row) => row.id)).toEqual([rows[0]?.id, marker.id]);
    expect(nuvio.map((row) => row.order)).toEqual([0, 1]);
    const stremio = normalizeHomeOrder(rows, 'stremio');
    expect(stremio).toHaveLength(3);
  });

  it('ranks browser groups lelivery first', () => {
    expect(homeCategoryRank('LeLibrary')).toBe(-10);
    expect(homeCategoryRank('Trending')).toBe(0);
    expect(homeCategoryRank('Popular')).toBe(1);
    expect(homeCategoryRank('Other')).toBe(5);
  });
});
