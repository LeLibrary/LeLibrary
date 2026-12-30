// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const app = require('../app.ts');
const { getConfiguredManifest } = app;
const { getClientIntegration, listClientIntegrations, clientInstallUrls } = require('../src/client-integrations/index.ts');
const { integrationManifestUrl } = require('../src/client-integrations/install-urls.ts');
const { encodeConfig } = require('../src/config/token-map.ts');
const { buildDiscoveryStreams } = require('../src/catalog/discovery.ts');

const BASE = 'https://dev.example.invalid';
const CONFIG = {
  provider: 'torbox', torboxApiKey: 'synthetic-key', tmdbApiKey: 'synthetic-tmdb',
  catalogTrendingMovies: true, catalogTrendingSeries: true,
};

function invokeRoute(path, params) {
  const layer = (app.router ?? app._router).stack.find(entry => entry.route?.path === path);
  assert.ok(layer, `missing route ${path}`);
  return new Promise((resolve, reject) => {
    const headers = {};
    const req = { params, query: {}, protocol: 'https', headers: {}, get: name => name === 'host' ? 'dev.example.invalid' : '' };
    const res = {
      statusCode: 200,
      setHeader(name, value) { headers[name] = value; },
      status(value) { this.statusCode = value; return this; },
      json(body) { resolve({ status: this.statusCode, body, headers }); return this; },
      send(body) { resolve({ status: this.statusCode, body, headers }); return this; },
    };
    layer.route.stack[0].handle(req, res, reject);
    setTimeout(() => reject(new Error(`route ${path} did not respond`)), 3000).unref();
  });
}

test('client registry exposes explicit supported and testing adapters', () => {
  const rows = listClientIntegrations();
  assert.deepEqual(rows.map(row => row.id), ['generic', 'stremio', 'nuvio', 'strmr', 'fusion', 'vidi', 'wuplay', 'streamup']);
  // StreamUp installs by manifest URL, so it advertises exactly that.
  assert.equal(getClientIntegration('streamup', { fallback: false }).label, 'StreamUp');
  assert.equal(getClientIntegration('strmr').status, 'testing');
  assert.equal(getClientIntegration('missing', { fallback: false }), null);
  assert.equal(getClientIntegration('missing').id, 'generic');
});

test('shared client integration UI ships local logos and testing action rows', () => {
  const publishPanel = fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'features', 'setup', 'shared', 'PublishPanel.tsx'), 'utf8');
  const assetDir = path.join(__dirname, '..', '..', 'frontend', 'public');
  assert.match(publishPanel, /client-integrations/);
  assert.match(publishPanel, /aria-label="More client integrations"/);
  assert.match(publishPanel, /client-status/);
  assert.ok(fs.existsSync(path.join(assetDir, 'nuvio.png')));

  for (const [file, signature] of [
    ['strmr.png', '89504e470d0a1a0a'],
    ['vidi.png', '89504e470d0a1a0a'],
    ['wuplay.png', '89504e470d0a1a0a'],
    ['fusion.jpg', 'ffd8ff'],
    ['streamup.webp', '52494646'],
  ]) {
    const logo = fs.readFileSync(path.join(assetDir, 'client-logos', file));
    assert.equal(logo.subarray(0, signature.length / 2).toString('hex'), signature, `${file} is not the expected image type`);
  }
});

test('client install URLs use a stable path with sibling protocol resources', () => {
  const urls = clientInstallUrls({ origin: `${BASE}/`, token: 'synthetic-token', client: 'strmr' });
  assert.equal(urls.base, `${BASE}/synthetic-token/i/strmr`);
  assert.equal(urls.manifest, `${urls.base}/manifest.json`);
  assert.equal(urls.manifest.includes('?'), false);
  assert.equal(integrationManifestUrl({ origin: BASE, token: 'synthetic-token', client: 'strmr' }), `${BASE}/synthetic-token/i/strmr/manifest.json`);
});

test('STRMR manifest is Stremio-like, movie/series-only, and preserves ID namespaces', () => {
  const raw = getConfiguredManifest(BASE, CONFIG, { token: 'synthetic-token', integration: 'stremio' });
  const projected = getClientIntegration('strmr').manifest({ manifest: raw, context: {} });
  assert.deepEqual(projected.types, ['movie', 'series']);
  assert.deepEqual(projected.idPrefixes, ['torbox:', 'tt']);
  assert.ok(projected.catalogs.some(row => row.id === 'torbox-movies'));
  assert.ok(projected.catalogs.some(row => row.id === 'torbox-trending-movies'));
  assert.equal(projected.catalogs.some(row => row.type === 'anime'), false);
  const stream = projected.resources.find(resource => resource && resource.name === 'stream');
  assert.deepEqual(stream.types, ['movie', 'series']);
  assert.deepEqual(stream.idPrefixes, ['torbox:', 'tt']);
});

test('existing Stremio and Nuvio adapters remain exact pass-through projections', () => {
  const stremioManifest = getConfiguredManifest(BASE, CONFIG, { token: 'synthetic-token', integration: 'stremio' });
  const nuvioManifest = getConfiguredManifest(BASE, CONFIG, { token: 'synthetic-token', integration: 'nuvio' });
  assert.strictEqual(getClientIntegration('stremio').manifest({ manifest: stremioManifest, context: {} }), stremioManifest);
  assert.strictEqual(getClientIntegration('nuvio').manifest({ manifest: nuvioManifest, context: {} }), nuvioManifest);
  assert.deepEqual(getClientIntegration('stremio').capabilities.types, ['movie', 'series', 'anime']);
  assert.equal(getClientIntegration('nuvio').capabilities.nativeFolderPush, true);
});

test('STRMR policy leaves margin below measured client deadlines', () => {
  const policy = getClientIntegration('strmr').requestPolicy;
  assert.ok(policy.catalogMs < 15_000);
  assert.ok(policy.metaMs < 15_000);
  assert.ok(policy.streamMs < 20_000);
  assert.ok(policy.externalMs < policy.streamMs);
});

test('StreamUp policy and response rules match the sUP developer kit limits', () => {
  const adapter = getClientIntegration('streamup', { fallback: false });
  assert.ok(adapter.requestPolicy.manifestMs < 6500);
  assert.ok(adapter.requestPolicy.catalogMs < 9000);
  assert.ok(adapter.requestPolicy.metaMs < 9000);
  assert.ok(adapter.requestPolicy.streamMs < 12000);
  assert.ok(adapter.requestPolicy.externalMs < adapter.requestPolicy.streamMs);

  const manyCatalogs = Array.from({ length: 300 }, (_, i) => ({ id: `c${i}`, type: 'movie' }));
  const projected = adapter.manifest({ manifest: { id: 'x', catalogs: manyCatalogs } });
  assert.equal(projected.catalogs.length, 250);

  const streams = [
    { name: 'Owned copy', description: '4K', url: 'https://cdn.example.com/movie.mkv' },
    { name: 'ℹ️ No streams found', description: 'notice', url: 'https://lelibrary.uk/stream-notice', _notice: true },
    { name: 'ℹ Some notice without flag', url: 'https://cdn.example.com/notice.mkv' },
    { name: 'Plain HTTP', url: 'http://cdn.example.com/movie.mkv' },
    { name: 'Local', url: 'https://media.local/movie.mkv' },
    { name: 'IP host', url: 'https://192.0.2.10/movie.mkv' },
    { name: 'Port', url: 'https://cdn.example.com:8443/movie.mkv' },
    { name: 'Credentials', url: 'https://user:pass@cdn.example.com/movie.mkv' },
    { name: 'Fragment', url: 'https://cdn.example.com/movie.mkv#t=10' },
    { name: 'Torrent', infoHash: 'a'.repeat(40) },
    { name: 'Web page', externalUrl: 'https://example.com/watch' },
    { name: 'YouTube', ytId: 'dQw4w9WgXcQ' },
    ...Array.from({ length: 130 }, (_, i) => ({ name: `Stream ${i}`, url: `https://cdn.example.com/movie-${i}.mkv` })),
  ];
  const body = adapter.response({ route: 'stream', body: { streams } });
  assert.equal(body.streams.length, 120);
  assert.equal(body.streams[0].name, 'Owned copy');
  assert.equal(body.streams.some((row) => row.url === 'http://cdn.example.com/movie.mkv'), false);
  assert.equal(body.streams.some((row) => row.infoHash), false);
  assert.equal(body.streams.some((row) => row.name.includes('notice')), false);
  assert.ok(body.streams.some((row) => row.ytId === 'dQw4w9WgXcQ'));

  const catalog = adapter.response({ route: 'catalog', body: { metas: Array.from({ length: 300 }, (_, i) => ({ id: `tt${i}` })) } });
  assert.equal(catalog.metas.length, 250);
  assert.equal(adapter.response({ route: 'meta', body: { meta: { id: 'tt1' } } }).meta.id, 'tt1');

  const collections = adapter.response({
    route: 'collections',
    body: [{
      id: 'collection-lelibrary-hub', title: 'LeLibrary',
      folders: [{
        id: 'folder-movies', title: 'Movies',
        catalogSources: [{ addonId: 'community.lelibrary.dev', catalogId: 'torbox-movies', type: 'movie', genre: '' }],
      }, {
        id: 'folder-length', title: 'Short or Long',
        catalogSources: [
          { addonId: 'community.lelibrary.dev', catalogId: 'torbox-movies-short', type: 'movie', genre: '' },
          { addonId: 'community.lelibrary.dev', catalogId: 'torbox-movies-long', type: 'movie', genre: '' },
        ],
        sources: [{ provider: 'tmdb', tmdbSourceType: 'PERSON', tmdbId: 525 }],
      }],
    }, {
      id: 'collection-pack', title: 'Pack',
      folders: [
        { id: 'folder-one', title: 'One', catalogSources: [{ addonId: 'community.lelibrary.dev', catalogId: 'lib-one', type: 'movie', genre: '' }] },
        { id: 'folder-two', title: 'Two', catalogSources: [{ addonId: 'community.lelibrary.dev', catalogId: 'lib-two', type: 'movie', genre: '' }] },
      ],
    }],
  });
  // The Hub is split one collection per folder so sUP shows each folder as its
  // own Home card; other collections keep their grouping.
  assert.deepEqual(collections.map((collection) => collection.id), [
    'collection-lelibrary-hub--folder-movies',
    'collection-lelibrary-hub--folder-length',
    'collection-pack',
  ]);
  assert.deepEqual(collections.slice(0, 2).map((collection) => collection.title), ['Movies', 'Short or Long']);
  assert.deepEqual(collections.slice(0, 2).map((collection) => collection.folders.length), [1, 1]);
  assert.deepEqual(collections[1].folders[0].sources, [
    { provider: 'tmdb', tmdbSourceType: 'PERSON', tmdbId: 525 },
    { provider: 'addon', addonId: 'community.lelibrary.dev', catalogId: 'torbox-movies-short', type: 'movie', genre: '' },
    { provider: 'addon', addonId: 'community.lelibrary.dev', catalogId: 'torbox-movies-long', type: 'movie', genre: '' },
  ]);
  assert.equal(collections[1].folders[0].catalogSources, undefined, 'facade uses the current sources shape only');
  assert.equal(collections[2].folders.length, 2, 'non-Hub collections stay grouped');
});

test('the app registers every sibling client facade route', () => {
  const paths = (app.router ?? app._router).stack.map(layer => layer.route?.path).filter(Boolean);
  for (const path of [
    '/:token/i/:client/manifest.json',
    '/:token/i/:client/catalog/:type/:catalogId.json',
    '/:token/i/:client/catalog/:type/:catalogId/:extra.json',
    '/:token/i/:client/meta/:type/:id.json',
    '/:token/i/:client/stream/:type/:id.json',
    '/:token/i/:client/collections.json',
    '/:token/i/:client/nuvio-collections.json',
  ]) assert.ok(paths.includes(path), `missing ${path}`);
});

test('StreamUp facade serves collections.json as a sibling resource for folder support', async () => {
  const token = encodeConfig({ provider: 'none' });
  for (const [routePath, client] of [
    ['/:token/i/:client/collections.json', 'streamup'],
    ['/:token/i/:client/nuvio-collections.json', 'streamup'],
  ]) {
    const response = await invokeRoute(routePath, { token, client });
    assert.equal(response.status, 200);
    assert.ok(Array.isArray(response.body));
    assert.match(response.headers['Cache-Control'] || '', /no-store/);
  }
});

test('STRMR facade delegates an IMDb stream request to the shared Custom Streams lane', async () => {
  const token = encodeConfig({ provider: 'none', customStreams: [{ name: 'Synthetic', url: 'https://media.invalid/movie.mp4', type: 'movie', ids: ['tt1234567'] }] });
  const response = await invokeRoute('/:token/i/:client/stream/:type/:id.json', {
    token, client: 'strmr', type: 'movie', id: 'tt1234567',
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.streams.length, 1);
  assert.equal(response.body.streams[0].url, 'https://media.invalid/movie.mp4');
  assert.match(response.headers['X-LeLibrary-Request-Id'], /^[a-f0-9]{12}$/);
  assert.match(response.headers['Server-Timing'], /config;dur=\d+\.\d, identity;dur=\d+\.\d, stream-bridge;dur=\d+\.\d, handler;dur=\d+\.\d/);
  assert.equal(response.headers['Server-Timing'].includes('synthetic-token'), false);
});

test('STRMR facade serves its projected manifest from the stable client base', async () => {
  const token = encodeConfig({ provider: 'none', customStreams: [{ name: 'Synthetic', url: 'https://media.invalid/movie.mp4', type: 'movie', ids: ['tt1234567'] }] });
  const response = await invokeRoute('/:token/i/:client/manifest.json', { token, client: 'strmr' });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.types, ['movie', 'series']);
  assert.deepEqual(response.body.idPrefixes, ['torbox:', 'tt']);
  assert.deepEqual(response.body.catalogs, []);
  assert.equal(response.body.configureUrl.includes('/i/strmr/'), false);
  assert.match(response.headers['Server-Timing'], /config;dur=.*collection-cache;dur=.*account-context;dur=.*projection;dur=.*handler;dur=/);
});

test('STRMR-style tt playback hands an owned movie to the existing torbox bridge first', async () => {
  let call;
  const runtime = {
    imdbToTmdbCached: async (key, imdbId) => ({ tmdbId: 278, imdbId }),
    cache: { makeKey: (...parts) => parts.join(':'), get: async () => null, set: async () => true },
    buildStreams: async (...args) => {
      call = args;
      return [{ name: 'Owned TorBox copy', url: 'https://owned.invalid/movie.mkv' }];
    },
    applyStreamNotices: async streams => streams,
  };
  const result = await buildDiscoveryStreams({
    config: { provider: 'torbox', torboxApiKey: 'synthetic-key' }, tmdbApiKey: 'synthetic-tmdb',
    type: 'movie', id: 'tt0111161', lang: 'en-US', customStreams: [], userKey: 'synthetic-user', externalAddons: [], runtime,
  });
  assert.equal(result.ownedCount, 1);
  assert.equal(result.streams[0].name, 'Owned TorBox copy');
  assert.equal(call[2], 'movie');
  assert.equal(call[3], 278);
  assert.equal(call[9].imdbId, 'tt0111161');
});

test('STRMR-style episode IDs preserve exact season and episode in the owned bridge', async () => {
  let call;
  await buildDiscoveryStreams({
    config: { provider: 'torbox', torboxApiKey: 'synthetic-key' }, tmdbApiKey: 'synthetic-tmdb',
    type: 'series', id: 'tt0096697:12:3', lang: 'en-US', customStreams: [], userKey: 'synthetic-user', externalAddons: [],
    runtime: {
      imdbToTmdbCached: async () => ({ tmdbId: 456 }),
      cache: { makeKey: (...parts) => parts.join(':'), get: async () => null, set: async () => true },
      buildStreams: async (...args) => { call = args; return []; },
      applyStreamNotices: async streams => streams,
    },
  });
  assert.equal(call[2], 'series');
  assert.equal(call[4], '12');
  assert.equal(call[5], '3');
  assert.equal(call[9].imdbId, 'tt0096697');
});

test('the owned bridge loads the title from the library index before building streams', async () => {
  const order = [];
  const result = await buildDiscoveryStreams({
    config: { provider: 'torbox', torboxApiKey: 'synthetic-key' }, tmdbApiKey: 'synthetic-tmdb',
    type: 'series', id: 'tt0096697:1:1', lang: 'en-US', customStreams: [], userKey: 'synthetic-user', externalAddons: [],
    runtime: {
      imdbToTmdbCached: async () => ({ tmdbId: 456 }),
      cache: { makeKey: (...parts) => parts.join(':'), get: async () => null, set: async () => true },
      hydrateOwnedIndex: async ({ userKey, tmdbId }) => { order.push(`hydrate:${userKey}:${tmdbId}`); return 1; },
      buildStreams: async () => { order.push('build'); return [{ name: 'Owned copy', url: 'https://cdn.example.invalid/e1.mkv' }]; },
      applyStreamNotices: async streams => streams,
    },
  });
  assert.deepEqual(order, ['hydrate:synthetic-user:456', 'build']);
  assert.equal(result.ownedCount, 1);
});

test('a failing library index never blocks the owned bridge', async () => {
  const result = await buildDiscoveryStreams({
    config: { provider: 'torbox', torboxApiKey: 'synthetic-key' }, tmdbApiKey: 'synthetic-tmdb',
    type: 'movie', id: 'tt0111161', lang: 'en-US', customStreams: [], userKey: 'synthetic-user', externalAddons: [],
    runtime: {
      imdbToTmdbCached: async () => ({ tmdbId: 278 }),
      cache: { makeKey: (...parts) => parts.join(':'), get: async () => null, set: async () => true },
      hydrateOwnedIndex: async () => { throw new Error('db down'); },
      buildStreams: async () => [{ name: 'Owned copy', url: 'https://cdn.example.invalid/m.mkv' }],
      applyStreamNotices: async streams => streams,
    },
  });
  assert.equal(result.ownedCount, 1);
});

test('an owned provider failure never discards external results', async () => {
  const result = await buildDiscoveryStreams({
    config: { provider: 'realdebrid', rdApiKey: 'synthetic-key' }, tmdbApiKey: 'synthetic-tmdb',
    type: 'movie', id: 'tt1234567', lang: 'en-US', customStreams: [], userKey: 'synthetic-user',
    externalAddons: ['torrentio'],
    runtime: {
      imdbToTmdbCached: async () => ({ tmdbId: 123 }),
      cache: { makeKey: (...parts) => parts.join(':'), get: async () => null, set: async () => true },
      buildStreams: async () => { throw new Error('[RD] Unexpected response format from /torrents'); },
      fetchExternalStreams: async () => [{ name: 'External fallback', url: 'https://external.invalid/movie.mp4', _externalPriority: 0 }],
      applyStreamNotices: async streams => streams,
    },
  });
  assert.equal(result.ownedCount, 0);
  assert.ok(result.streams.some((stream) => stream.name === 'External fallback'));
});

test('with early return on, a slow source never delays the owned copy', async () => {
  const started = Date.now();
  let fetched = false;
  const result = await buildDiscoveryStreams({
    config: { provider: 'premiumize', pmApiKey: 'synthetic-key', earlyReturnOnOwned: true },
    tmdbApiKey: 'synthetic-tmdb', type: 'movie', id: 'tt0133093', lang: 'en-US',
    customStreams: [], userKey: 'synthetic-user', externalAddons: ['torrentio', 'comet'],
    runtime: {
      imdbToTmdbCached: async () => ({ tmdbId: 603 }),
      cache: { makeKey: (...parts) => parts.join(':'), get: async () => null, set: async () => true },
      buildStreams: async () => [{ name: 'Owned copy', url: 'https://cdn.example.invalid/m.mkv' }],
      startExternalStreams: () => ({
        promise: new Promise(() => {}),
        snapshot: () => { fetched = true; return [{ name: 'Fast external', url: 'https://external.invalid/fast.mp4', _externalPriority: 0 }]; },
      }),
      earlyReturnGraceMs: 10,
      applyStreamNotices: async streams => streams,
    },
  });
  assert.equal(result.earlyReturned, true);
  assert.ok(fetched, 'the snapshot of sources that already answered is used');
  assert.ok(result.streams.some((stream) => stream.name === 'Owned copy'));
  assert.ok(result.streams.some((stream) => stream.name === 'Fast external'));
  assert.ok(Date.now() - started < 2000, 'the slow source did not hold the response');
});

test('without early return the full external list is still awaited', async () => {
  let resolved = false;
  const result = await buildDiscoveryStreams({
    config: { provider: 'premiumize', pmApiKey: 'synthetic-key' },
    tmdbApiKey: 'synthetic-tmdb', type: 'movie', id: 'tt0133093', lang: 'en-US',
    customStreams: [], userKey: 'synthetic-user', externalAddons: ['torrentio'],
    runtime: {
      imdbToTmdbCached: async () => ({ tmdbId: 603 }),
      cache: { makeKey: (...parts) => parts.join(':'), get: async () => null, set: async () => true },
      buildStreams: async () => [{ name: 'Owned copy', url: 'https://cdn.example.invalid/m.mkv' }],
      startExternalStreams: () => ({
        promise: new Promise((resolve) => setTimeout(() => { resolved = true; resolve([{ name: 'Slow external', url: 'https://external.invalid/slow.mp4', _externalPriority: 0 }]); }, 20)),
        snapshot: () => [],
      }),
      earlyReturnGraceMs: 5,
      applyStreamNotices: async streams => streams,
    },
  });
  assert.equal(result.earlyReturned, false);
  assert.equal(resolved, true);
  assert.ok(result.streams.some((stream) => stream.name === 'Slow external'));
});

test('early return still waits for the full list when there is no owned copy', async () => {
  let resolved = false;
  const result = await buildDiscoveryStreams({
    config: { provider: 'premiumize', pmApiKey: 'synthetic-key', earlyReturnOnOwned: true },
    tmdbApiKey: 'synthetic-tmdb', type: 'movie', id: 'tt0133093', lang: 'en-US',
    customStreams: [], userKey: 'synthetic-user', externalAddons: ['torrentio'],
    runtime: {
      imdbToTmdbCached: async () => ({ tmdbId: 603 }),
      cache: { makeKey: (...parts) => parts.join(':'), get: async () => null, set: async () => true },
      buildStreams: async () => [],
      startExternalStreams: () => ({
        promise: new Promise((resolve) => setTimeout(() => { resolved = true; resolve([{ name: 'Slow external', url: 'https://external.invalid/slow.mp4', _externalPriority: 0 }]); }, 20)),
        snapshot: () => [],
      }),
      earlyReturnGraceMs: 5,
      applyStreamNotices: async streams => streams,
    },
  });
  assert.equal(result.earlyReturned, false);
  assert.equal(resolved, true);
  assert.ok(result.streams.some((stream) => stream.name === 'Slow external'));
});

test('a missing owned match still returns external results within the STRMR sub-budget', async () => {
  let externalBudget;
  const result = await buildDiscoveryStreams({
    config: { provider: 'none' }, tmdbApiKey: 'synthetic-tmdb', type: 'movie', id: 'tt7654321',
    lang: 'en-US', customStreams: [], userKey: '', externalAddons: ['synthetic'], requestPolicy: { externalMs: 9000 },
    runtime: {
      imdbToTmdbCached: async () => null,
      fetchExternalStreams: async (ids, config, type, id, budget) => { externalBudget = budget; return [{ name: 'External fallback', url: 'https://external.invalid/movie.mp4' }]; },
      applyStreamNotices: async streams => streams,
    },
  });
  assert.equal(externalBudget, 9000);
  assert.equal(result.ownedCount, 0);
  assert.equal(result.streams.length, 1);
});

test('STRMR search and skip facade paths fail closed without required metadata config', async () => {
  const token = encodeConfig({ provider: 'none', customStreams: [{ name: 'Synthetic', url: 'https://media.invalid/movie.mp4', type: 'movie', ids: ['tt1234567'] }] });
  for (const extra of ['search=matrix', 'skip=20']) {
    const response = await invokeRoute('/:token/i/:client/catalog/:type/:catalogId/:extra.json', {
      token, client: 'strmr', type: 'movie', catalogId: 'lelibrary-search-movies', extra,
    });
    assert.equal(response.status, 200);
    assert.deepEqual(response.body.metas, []);
  }
});

export interface ClientIntegrationsTestTestModule {};

test('StreamUp uses the Nuvio-dialect manifest so collections folder sources resolve', () => {
  assert.equal(getClientIntegration('streamup', { fallback: false }).manifestMode, 'nuvio');
  const config = {
    provider: 'none', tmdbApiKey: 'synthetic-tmdb', nuvioUsenet: true, wizard: true,
    collections: [{
      id: 'collection-saved', title: 'Saved Picks',
      folders: [{
        id: 'folder-saved', title: 'Trending',
        catalogSources: [{ catalogId: 'lib-trending_movies', type: 'movie' }],
      }],
    }],
  };
  const manifest = getConfiguredManifest(BASE, config, {
    token: 'synthetic-token', integration: 'nuvio', collectionRefs: ['trending_movies'],
  });
  const compact = manifest.catalogs.find((row) => row.id === 'lelibrary-curated-movie');
  assert.ok(compact, 'compact curated route is declared');
  assert.deepEqual(compact.extra.find((entry) => entry.name === 'genre')?.options, ['Trending Movies']);
});

test('StreamUp facade manifest declares every own-addon catalogue its collections use', async () => {
  const token = encodeConfig({
    provider: 'torbox', torboxApiKey: 'synthetic-tmdb', tmdbApiKey: 'synthetic-tmdb',
    nuvioCollectionPacks: ['genres'],
  });
  const collections = await invokeRoute('/:token/i/:client/collections.json', { token, client: 'streamup' });
  assert.equal(collections.status, 200);
  const manifest = await invokeRoute('/:token/i/:client/manifest.json', { token, client: 'streamup' });
  assert.equal(manifest.status, 200);
  const declared = new Set((manifest.body.catalogs || []).map((row) => `${row.type}:${row.id}`));
  const used = new Set();
  for (const collection of collections.body || []) {
    for (const folder of collection.folders || []) {
      for (const source of [...(folder.sources || []), ...(folder.catalogSources || [])]) used.add(`${source.type}:${source.catalogId}`);
    }
  }
  for (const source of used) assert.ok(declared.has(source), `${source} declared on the StreamUp manifest`);
  // The owned-franchise backing catalogue is declared too (nuvio dialect),
  // even before its folders are built, so franchise folders never open empty.
  assert.ok(declared.has('movie:torbox-collections'), 'franchise backing catalogue declared');
});

test('collections.json hydrates an old Hub with its current folders, order and covers', async () => {
  const engine = require('../src/library/engine.ts');
  const original = engine.isIndexed;
  engine.isIndexed = () => true;
  try {
    const token = encodeConfig({
      provider: 'none', tmdbApiKey: 'synthetic-tmdb', nuvioUsenet: true, catalogFranchises: false,
      collections: [{
        id: 'collection-lelibrary-hub', title: 'LeLibrary',
        folders: [
          { id: 'folder-lelibrary-hub-movies', title: 'Movies', tileShape: 'LANDSCAPE', coverImageUrl: 'https://example.test/movies.jpg', focusGifEnabled: false, focusGifUrl: '', catalogSources: [{ addonId: '', addonUrl: '', catalogId: 'torbox-movies', type: 'movie', genre: '' }] },
          { id: 'folder-lelibrary-hub-shows', title: 'Shows', tileShape: 'LANDSCAPE', coverImageUrl: 'https://example.test/shows.jpg', focusGifEnabled: false, focusGifUrl: '', catalogSources: [{ addonId: '', addonUrl: '', catalogId: 'torbox-series', type: 'series', genre: '' }] },
        ],
      }],
    });
    assert.ok(token.length <= 2048, 'legacy token stays decodable');
    const facade = await invokeRoute('/:token/i/:client/collections.json', { token, client: 'streamup' });
    assert.equal(facade.status, 200);
    // The facade splits the Hub into one collection per folder (for Home),
    // while the plain document stays one grouped Hub collection.
    const hubCollections = facade.body.filter((collection) => collection.id.startsWith('collection-lelibrary-hub--'));
    assert.ok(hubCollections.length > 1, 'the saved Hub is served split per folder on the facade');
    assert.ok(hubCollections.every((collection) => collection.folders.length === 1));
    const hubFolders = hubCollections.map((collection) => collection.folders[0]);
    assert.deepEqual(hubFolders.map((folder) => folder.id), [
      'folder-lelibrary-hub-movies', 'folder-lelibrary-hub-shows', 'folder-lelibrary-hub-anime',
      'folder-lelibrary-hub-favourites', 'folder-lelibrary-hub-new', 'folder-lelibrary-hub-added',
      'folder-lelibrary-hub-top', 'folder-lelibrary-hub-4k', 'folder-lelibrary-hub-hdr',
      'folder-lelibrary-hub-family', 'folder-lelibrary-hub-length',
    ], 'frame-only folders are added in Hub order; empty genre tabs stay out');
    for (const [id, stem] of [
      ['folder-lelibrary-hub-favourites', 'favourites'],
      ['folder-lelibrary-hub-top', 'top'],
      ['folder-lelibrary-hub-added', 'added'],
    ]) {
      const folder = hubFolders.find((entry) => entry.id === id);
      assert.equal(folder.coverImageUrl, `https://dev.example.invalid/collection-assets/collections/covers/lelibrary-hub-${stem}-v3.jpg?v=3`);
      assert.equal(folder.heroBackdropUrl, folder.coverImageUrl);
      assert.match(folder.focusGifUrl, new RegExp(`lelibrary-hub-${stem}-focus-v3\\.gif\\?v=3$`));
      assert.equal(folder.tileShape, 'LANDSCAPE');
    }
    const favourites = hubFolders.find((entry) => entry.id === 'folder-lelibrary-hub-favourites');
    assert.deepEqual(favourites.sources.map((source) => source.catalogId),
      ['lelibrary-user-favourites-movie', 'lelibrary-user-favourites-series']);
  } finally {
    engine.isIndexed = original;
  }
});

test('collections.json renders the saved studio document and matches the manifest', async () => {
  const token = encodeConfig({
    provider: 'none', tmdbApiKey: 'synthetic-tmdb', nuvioUsenet: true, wizard: true,
    catalogFranchises: false,
    collections: [{
      id: 'collection-saved', title: 'Saved Picks',
      folders: [
        {
          id: 'folder-saved', title: 'Trending', tileShape: 'LANDSCAPE',
          coverImageUrl: '/collection-assets/collections/covers/lelibrary-hub-movies-v3.jpg',
          heroBackdropUrl: '/collection-assets/collections/covers/lelibrary-hub-movies-v3.jpg',
          catalogSources: [{ catalogId: 'lib-trending_movies', type: 'movie' }],
        },
        {
          id: 'folder-native', title: 'Nolan',
          catalogSources: [],
          nativeSources: [{ provider: 'tmdb', tmdbSourceType: 'PERSON', tmdbId: 525, title: 'Christopher Nolan', mediaType: 'MOVIE', sortBy: 'popularity.desc', filters: {} }],
        },
      ],
    }],
  });
  assert.ok(token.length <= 2048, 'legacy token stays decodable');
  const collections = await invokeRoute('/:token/collections.json', { token });
  assert.equal(collections.status, 200);
  assert.equal(collections.body.length, 1, 'the saved collection is the only one');
  const folder = collections.body[0].folders.find((entry) => entry.id === 'folder-saved');
  assert.deepEqual(folder.catalogSources[0], {
    addonId: collections.body[0].folders[0].catalogSources[0].addonId,
    catalogId: 'lelibrary-curated-movie',
    type: 'movie',
    genre: 'Trending Movies',
  });
  assert.equal(folder.tileShape, 'LANDSCAPE');
  // sUP renders each folder's own cover inside the collection; local art
  // must be an absolute, versioned URL on this host (never a relative path).
  for (const key of ['coverImageUrl', 'heroBackdropUrl']) {
    assert.equal(folder[key], 'https://dev.example.invalid/collection-assets/collections/covers/lelibrary-hub-movies-v3.jpg?v=3');
  }
  const nativeFolder = collections.body[0].folders.find((entry) => entry.id === 'folder-native');
  assert.equal(nativeFolder.sources[0].provider, 'tmdb');
  assert.equal(nativeFolder.sources[0].tmdbId, 525);

  const manifest = await invokeRoute('/:token/manifest.json', { token });
  assert.equal(manifest.status, 200);
  const compact = manifest.body.catalogs.find((row) => row.id === 'lelibrary-curated-movie');
  assert.ok(compact, 'manifest advertises the same compact route the folder source uses');
  assert.ok(compact.extra.find((entry) => entry.name === 'genre')?.options.includes('Trending Movies'));

  const facade = await invokeRoute('/:token/i/:client/manifest.json', { token, client: 'streamup' });
  assert.equal(facade.status, 200);
  assert.ok(facade.body.catalogs.some((row) => row.id === 'lelibrary-curated-movie'));
  const facadeCollections = await invokeRoute('/:token/i/:client/collections.json', { token, client: 'streamup' });
  assert.equal(facadeCollections.status, 200);
  assert.deepEqual(facadeCollections.body[0].folders[0].sources, [{
    provider: 'addon',
    addonId: collections.body[0].folders[0].catalogSources[0].addonId,
    catalogId: 'lelibrary-curated-movie',
    type: 'movie',
    genre: 'Trending Movies',
  }], 'facade emits the current sources shape so sUP can cross-reference folder catalogues');
  assert.equal(facadeCollections.body[0].folders[0].catalogSources, undefined);
});
