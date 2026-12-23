// @ts-nocheck
const { test } = require('node:test');
const assert = require('node:assert/strict');

const { getConfiguredManifest, resolveIntegration } = require('../app.ts');

function fakeReq({ clientIntegration = null, query = {}, userAgent = '' } = {}) {
  return {
    clientIntegration,
    query,
    headers: { 'user-agent': userAgent },
    get: (name) => (String(name).toLowerCase() === 'user-agent' ? userAgent : ''),
  };
}

test('integration resolution prefers explicit signals, then saved player, then UA', () => {
  const stremioFacade = { manifestMode: 'stremio' };
  const nuvioFacade = { manifestMode: 'nuvio' };
  assert.equal(resolveIntegration(fakeReq({ clientIntegration: stremioFacade }), {}), 'stremio');
  assert.equal(resolveIntegration(fakeReq({ clientIntegration: nuvioFacade }), {}), 'nuvio');
  assert.equal(resolveIntegration(fakeReq({ query: { integration: 'stremio' } }), {}), 'stremio');
  assert.equal(resolveIntegration(fakeReq(), { wizardPlatform: 'stremio' }), 'stremio');
  assert.equal(resolveIntegration(fakeReq(), { wizardPlatform: 'nuvio' }), 'nuvio');
  assert.equal(
    resolveIntegration(fakeReq({ userAgent: 'Mozilla/5.0 StremioShell/4.4.165' }), {}),
    'stremio'
  );
  // Doubt defaults to nuvio (today's behavior): unknown agents, and a UA
  // claiming both, never promote.
  assert.equal(resolveIntegration(fakeReq({ userAgent: 'curl/8.0' }), {}), 'nuvio');
  assert.equal(resolveIntegration(fakeReq({ userAgent: 'Stremio Nuvio bridge' }), {}), 'nuvio');
  assert.equal(resolveIntegration(fakeReq(), {}), 'nuvio');
});
const providers = require('../src/providers/index.ts');
const franchise = require('../src/catalog/franchise-collections.ts');

const BASE = 'http://localhost:7860';
const LEGACY = { provider: 'torbox', torboxApiKey: 'tb-franchise-test', tmdbApiKey: 'tmdb-test' };

function seedFranchises() {
  const userKey = providers.getUserKey(LEGACY);
  franchise.cacheCollections(userKey, 'en-US', [
    { id: 'torbox:collection:toy-story-bxgqk', name: 'Toy Story Collection', collectionId: 10194, videos: [] },
    { id: 'torbox:collection:jurassic-park-kqzmt', name: 'Jurassic Park Collection', collectionId: 329, videos: [] },
  ]);
  return userKey;
}

test('stremio manifest advertises one movie catalog per built franchise', () => {
  seedFranchises();
  const m = getConfiguredManifest(BASE, LEGACY, { integration: 'stremio' });
  const ids = m.catalogs.map((c) => c.id);
  assert.ok(ids.includes('torbox-collection-toy-story-bxgqk'), 'toy story franchise row');
  const row = m.catalogs.find((c) => c.id === 'torbox-collection-toy-story-bxgqk');
  assert.equal(row.type, 'movie');
  assert.equal(row.name, 'Toy Story');
  assert.ok(!ids.includes('torbox-collections'), 'single row replaced by per-franchise rows');
});

test('cold stremio manifest falls back to the single collections row', () => {
  const userKey = providers.getUserKey(LEGACY);
  franchise.cacheCollections(userKey, 'en-US', []);
  const m = getConfiguredManifest(BASE, LEGACY, { integration: 'stremio' });
  const ids = m.catalogs.map((c) => c.id);
  assert.ok(ids.includes('torbox-collections'), 'single fallback row present when nothing built');
  assert.ok(!ids.some((id) => String(id).startsWith('torbox-collection-')), 'no per-franchise rows when cold');
});

test('nuvio keeps the single compact row its folders point at', () => {
  seedFranchises();
  const m = getConfiguredManifest(BASE, { ...LEGACY, wizard: true }, { integration: 'nuvio' });
  const ids = m.catalogs.map((c) => c.id);
  assert.ok(ids.includes('torbox-collections'), 'compact row kept for nuvio folders');
  assert.ok(!ids.some((id) => String(id).startsWith('torbox-collection-')), 'no per-franchise rows on nuvio');
});

test('a disabled Movie Collections toggle hides the franchise catalogs on both clients', () => {
  seedFranchises();
  for (const config of [
    { ...LEGACY, collectionHomeRows: [] },
    { ...LEGACY, collectionHomeRows: [{ id: 'r1', enabled: true, order: 0, title: 'My Movies', source: { catalogId: 'torbox-movies', type: 'movie' } }] },
    { ...LEGACY, catalogFranchises: false },
    { ...LEGACY, __configScope: { type: 'config', tier: 'full', uuid: 'u1' } },
  ]) {
    const nuvio = getConfiguredManifest(BASE, config, { integration: 'nuvio' });
    assert.ok(!nuvio.catalogs.some((c) => c.id === 'torbox-collections'), 'nuvio hides the compact franchise row');
    const stremio = getConfiguredManifest(BASE, config, { integration: 'stremio' });
    assert.ok(!stremio.catalogs.some((c) => c.id === 'torbox-collections' || String(c.id).startsWith('torbox-collection-')));
    const search = getConfiguredManifest(BASE, { ...config, searchOptions: { collections: true } }, { integration: 'nuvio' });
    assert.ok(!search.catalogs.some((c) => c.id === 'lelibrary-search-collections'), 'no collections search row when off');
  }
});

test('manifest catalogues follow the saved Home order for sUP', () => {
  seedFranchises();
  const rows = [
    { id: 'row-native-my-shows', title: 'My Shows', enabled: true, order: 0, source: { id: 'torbox-series', catalogId: 'torbox-series', type: 'series', addonId: '' } },
    { id: 'row-native-my-movies', title: 'My Movies', enabled: true, order: 1, source: { id: 'torbox-movies', catalogId: 'torbox-movies', type: 'movie', addonId: '' } },
  ];
  const base = { ...LEGACY, wizard: true, collectionHomeRows: rows };
  const withoutLayout = getConfiguredManifest(BASE, base, {
    integration: 'nuvio', homeRows: rows, qualityRefs: ['torbox-movies-4k', 'torbox-series-4k'],
  });
  const plain = withoutLayout.catalogs.filter((c) => !String(c.id).startsWith('lelibrary-search-')).map((c) => c.id);
  assert.equal(plain[0], 'torbox-series', 'row order controls the first catalog');
  assert.equal(plain[1], 'torbox-movies', 'the next Home row follows');
  assert.ok(plain.includes('torbox-movies-4k') && plain.includes('torbox-series-4k'), 'backing rows stay declared');

  const withLayout = getConfiguredManifest(BASE, {
    ...base,
    homeOrder: ['collection-lelibrary-hub', 'row-native-my-movies', 'row-native-my-shows'],
  }, { integration: 'nuvio', homeRows: rows, qualityRefs: ['torbox-movies-4k', 'torbox-series-4k'] });
  const ordered = withLayout.catalogs.filter((c) => !String(c.id).startsWith('lelibrary-search-')).map((c) => c.id);
  assert.equal(ordered[0], 'torbox-movies', 'homeOrder doc ids win over row.order');
  assert.equal(ordered[1], 'torbox-series');
  assert.ok(ordered.slice(2).includes('torbox-movies-4k'), 'backing rows follow the ranked Home rows');
  assert.ok(ordered.slice(2).includes('torbox-series-4k'));
});

test('without a saved Home layout, visible library rows still come before hidden backing rows', () => {
  const config = {
    ...LEGACY,
    __configScope: { type: 'config', tier: 'full' },
  };
  const m = getConfiguredManifest(BASE, config, {
    integration: 'nuvio',
    qualityRefs: ['torbox-movies-4k', 'torbox-series-4k'],
  });
  const order = m.catalogs.filter((c) => !String(c.id).startsWith('lelibrary-search-')).map((c) => c.id);
  // Visible Home rows (no showInHome:false) keep their order first: My Movies,
  // then My Series; hidden 4K backing rows come after both.
  assert.equal(order[0], 'torbox-movies');
  assert.equal(order[1], 'torbox-series');
  assert.ok(order.indexOf('torbox-movies-4k') > 1);
  assert.ok(order.indexOf('torbox-series-4k') > 1);
});

test('an enabled Movie Collections marker wins over a stale legacy opt-out', () => {
  seedFranchises();
  const config = {
    ...LEGACY,
    catalogFranchises: false,
    searchOptions: { collections: true },
    collectionHomeRows: [{
      id: 'native-franchise-collection', title: 'LeLibrary Movie Collections', enabled: true, order: 0,
      _nativeFranchiseCollection: true, source: { catalogId: 'torbox-collections', type: 'movie' },
    }],
  };
  const manifest = getConfiguredManifest(BASE, config, { integration: 'nuvio' });
  assert.ok(manifest.catalogs.some((c) => c.id === 'torbox-collections'));
  assert.ok(manifest.catalogs.some((c) => c.id === 'lelibrary-search-collections'));
});

export interface ManifestFranchiseRowsTestModule {};
