// @ts-nocheck
// Discovery-backed Favourites: no library rows, tt ids for Nuvio's built-in
// Usenet source. The TMDB, setup store and cache boundaries are stubbed.
const test = require('node:test');
const assert = require('node:assert/strict');

const runtime = require('../src/setup/runtime.ts');
const favourites = require('../src/setup/favourites-store.ts');
const tmdb = require('../src/media/tmdb.ts');
const builder = require('../src/catalog/builder.ts');
const cache = require('../src/runtime/cache.ts');

runtime.getSetupPool = () => ({ query: async () => ({ rows: [] }) });
favourites.list = async () => [
  { mediaType: 'movie', tmdbId: 101, addedAt: '2026-11-29T10:00:00Z' },
  { mediaType: 'series', tmdbId: 202, addedAt: '2026-11-28T10:00:00Z' },
];
tmdb.getMetadata = async (_key, id, type) => type === 'movie'
  ? { id: `torbox:movie:${id}`, tmdbId: id, imdbId: 'tt0000101', type: 'movie', name: 'Film', poster: 'p.jpg' }
  : { id: `torbox:series:${id}`, tmdbId: id, imdbId: 'tt0000202', type: 'series', name: 'Show', poster: 's.jpg', videos: [{ id: 'tt0000202:1:2', imdbId: 'tt0000202' }] };
builder.enhanceMeta = async () => {};
cache.get = async () => null;
cache.set = async () => {};

const { buildDiscoveryFavourites } = require('../src/catalog/favourites-discovery.ts');

const config = { __configScope: { type: 'config', uuid: '123e4567-e89b-42d3-a456-426614174000' }, tmdbApiKey: 'synthetic' };

test('favourites are filled from TMDB with tt ids, no library rows', async () => {
  const movies = await buildDiscoveryFavourites({ config, type: 'movie', lang: 'en-US' });
  assert.equal(movies.metas.length, 1);
  assert.equal(movies.metas[0].id, 'tt0000101');
  assert.equal(movies.metas[0].name, 'Film');

  const series = await buildDiscoveryFavourites({ config, type: 'series', lang: 'en-US' });
  assert.equal(series.metas.length, 1);
  assert.equal(series.metas[0].id, 'tt0000202');
  assert.equal(series.metas[0].videos[0].id, 'tt0000202:1:2');
});

test('a setup without a config scope has no favourites catalogue', async () => {
  const out = await buildDiscoveryFavourites({ config: { tmdbApiKey: 'x' }, type: 'movie' });
  assert.deepEqual(out.metas, []);
});
