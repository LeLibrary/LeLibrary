// @ts-nocheck
// The discovery owned bridge must not run the legacy full-provider scan for a
// title the user does not own. buildStreams falls back to fetchDownloads() +
// matching every file when its in-memory index has no rows, and the bridge used
// to call it for every unowned tt: title, on the request path. With a large
// library that is seconds of work before any stream is returned.
const test = require('node:test');
const assert = require('node:assert/strict');

const { buildDiscoveryStreams } = require('../src/catalog/discovery.ts');

const config = {
  provider: 'torbox',
  torboxApiKey: 'synthetic-owned-bridge-key',
  tmdbApiKey: 'synthetic-tmdb-key',
  streamAddons: ['torrentio'],
  streamNotices: 'off',
};

const EXTERNAL = {
  name: 'Torrentio\n1080p',
  title: 'WWE.FridayNight.Smackdown.2026.12.11.1080p.WEB-DL\n👤 10 💾 8 GB ⚙️ Torrentio',
  url: 'https://example.com/external',
};
const OWNED = {
  name: '[TB⚡] LeLibrary (Your Media) 1080p',
  url: 'https://example.com/owned',
  behaviorHints: { filename: 'WWE.FridayNight.Smackdown.2026.12.11.WEB.MULTi.1080p.H265-SkY.mkv' },
};

function memoryCache() {
  const store = new Map();
  return {
    makeKey: (...parts) => parts.filter(Boolean).join(':'),
    get: async (key) => store.get(key) || null,
    set: async (key, value) => { store.set(key, value); },
  };
}

function run({ indexed, hydrated, cache, hydrateThrows = false }) {
  const calls = { build: 0, hydrate: 0 };
  return buildDiscoveryStreams({
    config,
    tmdbApiKey: config.tmdbApiKey,
    type: 'series',
    id: 'tt0227972:28:50',
    lang: 'en-US',
    customStreams: [],
    userKey: 'owned-bridge-test',
    externalAddons: ['torrentio'],
    requestPolicy: {},
    runtime: {
      imdbToTmdbCached: async () => ({ tmdbId: 1549 }),
      hydrateOwnedIndex: async () => {
        calls.hydrate += 1;
        if (hydrateThrows) throw new Error('database unavailable');
        return hydrated;
      },
      isIndexed: () => indexed,
      buildStreams: async () => { calls.build += 1; return [{ ...OWNED }]; },
      fetchExternalStreams: async () => [{ ...EXTERNAL }],
      applyStreamNotices: async (streams) => streams,
      cache: cache || memoryCache(),
    },
  }).then((result) => ({ result, calls }));
}

test('an unowned title on the indexed engine never triggers the provider scan', async () => {
  const cache = memoryCache();
  const { result, calls } = await run({ indexed: true, hydrated: 0, cache });
  assert.equal(calls.build, 0, 'buildStreams must not run for an unowned title');
  assert.equal(calls.hydrate, 1);
  assert.equal(result.ownedCount, 0);
  assert.ok(result.streams.some((stream) => stream.url === EXTERNAL.url));

  // The empty owned result is cached: a second open does not even query the DB.
  const again = await run({ indexed: true, hydrated: 0, cache });
  assert.equal(again.calls.hydrate, 0, 'the cached empty owned result should be reused');
  assert.equal(again.calls.build, 0);
});

test('an owned title still builds its owned streams', async () => {
  const { result, calls } = await run({ indexed: true, hydrated: 2 });
  assert.equal(calls.build, 1);
  assert.equal(result.ownedCount, 1);
  assert.ok(result.streams.some((stream) => stream.url === OWNED.url && stream._owned === true));
});

test('legacy (non-indexed) setups keep the provider fallback', async () => {
  const { calls } = await run({ indexed: false, hydrated: 0 });
  assert.equal(calls.build, 1, 'legacy builds have no index of their own');
});

test('a failed library lookup keeps the provider fallback', async () => {
  const { calls } = await run({ indexed: true, hydrated: 0, hydrateThrows: true });
  assert.equal(calls.build, 1, 'a database error must not hide owned copies');
});

export interface DiscoveryOwnedBridgeTestModule {};
