// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');
const { remapLibrarySources, libraryCatalogPrefix } = require('../src/catalog/collection-plan.ts');

const HUB = [{
  id: 'collection-lelibrary-hub',
  title: 'LeLibrary',
  folders: [
    { id: 'movies', title: 'Movies', catalogSources: [{ addonId: '', catalogId: 'torbox-movies', type: 'movie', genre: '' }] },
    { id: '4k', title: '4K', catalogSources: [{ addonId: '', catalogId: 'torbox-movies-4k', type: 'movie', genre: '' }, { addonId: '', catalogId: 'torbox-series-4k', type: 'series', genre: '' }] },
    { id: 'franchise', title: 'Collections', catalogSources: [{ addonId: '', catalogId: 'torbox-collections', type: 'movie', genre: '' }] },
    { id: 'external', title: 'Other', catalogSources: [{ addonId: 'com.example.addon', catalogId: 'com.example.list', type: 'movie', genre: '' }] },
  ],
}];

test('a Hub saved on TorBox follows the active AltMount provider', () => {
  const remapped = remapLibrarySources(HUB, ['am'], 'am');
  const ids = remapped[0].folders.flatMap((f) => f.catalogSources.map((s) => s.catalogId));
  assert.deepEqual(ids, ['am-movies', 'am-movies-4k', 'am-series-4k', 'torbox-collections', 'com.example.list']);
  // The input document is never mutated: the editor still holds its own copy.
  assert.equal(HUB[0].folders[0].catalogSources[0].catalogId, 'torbox-movies');
});

test('a Hub follows Debrid-Link to dl-* when it is the active provider', () => {
  assert.equal(libraryCatalogPrefix('dl-movies'), 'dl');
  const remapped = remapLibrarySources(HUB, ['dl'], 'dl');
  const ids = remapped[0].folders.flatMap((f) => f.catalogSources.map((s) => s.catalogId));
  assert.deepEqual(ids, ['dl-movies', 'dl-movies-4k', 'dl-series-4k', 'torbox-collections', 'com.example.list']);
});

test('an active provider prefix is kept, including multi-provider setups', () => {
  const remapped = remapLibrarySources(HUB, ['torbox', 'am'], 'torbox');
  assert.equal(remapped[0].folders[0].catalogSources[0].catalogId, 'torbox-movies');
});

test('the fixed collections rows never count as a provider prefix', () => {
  // The manifest always declares torbox-collections (and per-franchise
  // torbox-collection-* on Stremio) whatever the provider is. If those
  // counted, a stale torbox-* folder source would look active and never remap.
  assert.equal(libraryCatalogPrefix('torbox-collections'), '');
  assert.equal(libraryCatalogPrefix('torbox-collection-abc'), '');
  assert.equal(libraryCatalogPrefix('am-collections'), '');
  // End to end the way the push derives it: manifest ids including the fixed
  // torbox-collections row must yield only the real library prefix.
  const manifestIds = ['am-movies', 'am-series', 'torbox-collections'];
  const active = [...new Set(manifestIds.map(libraryCatalogPrefix).filter(Boolean))];
  assert.deepEqual(active, ['am']);
  const remapped = remapLibrarySources(HUB, active, active[0]);
  assert.equal(remapped[0].folders[0].catalogSources[0].catalogId, 'am-movies');
});

test('Hide Anime strips the Hub Anime folder instead of dropping the Hub', () => {
  const { compileCollectionPlan } = require('../src/catalog/collection-plan.ts');
  const withAnime = [{
    id: 'collection-lelibrary-hub',
    title: 'LeLibrary',
    folders: [
      { id: 'movies', title: 'Movies', catalogSources: [{ addonId: '', catalogId: 'am-movies', type: 'movie', genre: '' }] },
      { id: 'anime', title: 'Anime', catalogSources: [{ addonId: '', catalogId: 'am-anime', type: 'series', genre: '' }] },
    ],
  }];
  const plan = compileCollectionPlan({ collections: withAnime, integration: 'nuvio', hideAnime: true });
  assert.equal(plan.collections.length, 1, 'the Hub survives Hide Anime');
  assert.deepEqual(plan.collections[0].folders.map((f) => f.title), ['Movies']);
  const shown = compileCollectionPlan({ collections: withAnime, integration: 'nuvio', hideAnime: false });
  assert.deepEqual(shown.collections[0].folders.map((f) => f.title).sort(), ['Anime', 'Movies']);
});

test('Hide Anime still drops a fully anime imported collection', () => {
  const { compileCollectionPlan } = require('../src/catalog/collection-plan.ts');
  const imported = [{
    id: 'collection-community-xyz', title: 'Anime Picks', _import: true,
    folders: [{ id: 'f1', title: 'Anime', catalogSources: [{ addonId: '', catalogId: 'am-anime', type: 'series', genre: '' }] }],
  }];
  const plan = compileCollectionPlan({ collections: imported, integration: 'nuvio', hideAnime: true });
  assert.equal(plan.collections.length, 0, 'an imported anime collection is still dropped whole');
});

test('only known library prefixes are remapped', () => {
  assert.equal(libraryCatalogPrefix('am-movies'), 'am');
  assert.equal(libraryCatalogPrefix('com.example.list'), '');
  const remapped = remapLibrarySources(HUB, [], '');
  assert.deepEqual(remapped, HUB);
});

test('every Usenet/WebDAV provider follows the same remap', () => {
  const providers = require('../src/providers/index.ts');
  for (const id of ['altmount', 'nzbdav', 'webdav', 'stremthru']) {
    const prefix = providers.PROVIDER_META[id].cat;
    const remapped = remapLibrarySources(HUB, [prefix], prefix);
    assert.equal(
      remapped[0].folders[0].catalogSources[0].catalogId,
      `${prefix}-movies`,
      `${id} (${prefix}) must replace the stale TorBox source`,
    );
    assert.equal(
      remapped[0].folders[1].catalogSources[0].catalogId,
      `${prefix}-movies-4k`,
      `${id} (${prefix}) must replace the 4K source`,
    );
  }
});
