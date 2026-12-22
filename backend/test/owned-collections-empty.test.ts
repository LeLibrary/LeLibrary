// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { mountCollectionsRoutes } = require('../src/routes/collections.ts');
const franchise = require('../src/catalog/franchise-collections.ts');
const providers = require('../src/providers/index.ts');
const { LIBRARY_COLLECTION_ID } = require('../src/catalog/nuvio-library-collections.ts');

test('a library with no franchise films answers the push at once, with an empty owned collection', async () => {
  const config = { provider: 'torbox', torboxApiKey: 'tb-synthetic', tmdbApiKey: 'tmdb-synthetic' };
  franchise.cacheCollections(providers.getUserKey(config), 'en-US', []);
  const app = express();
  mountCollectionsRoutes(app, { resolveConfig: async () => config });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  try {
    const started = Date.now();
    const res = await fetch(`http://127.0.0.1:${server.address().port}/tok/collections.json?owned_only=1`);
    const body = await res.json();
    assert.ok(Date.now() - started < 5000, 'no waiting for a build that already finished');
    const owned = body.find((c) => c.id === LIBRARY_COLLECTION_ID);
    assert.ok(owned, 'the owned collection is present, so the push is not "still building"');
    assert.equal((owned.folders || []).length, 0);
  } finally { server.close(); }
});

test('a disabled Movie Collections toggle omits the owned franchise collection', async () => {
  const config = {
    provider: 'torbox', torboxApiKey: 'tb-synthetic-2', tmdbApiKey: 'tmdb-synthetic',
    __configScope: { type: 'config', tier: 'partial', uuid: 'u-disabled' },
    collections: [{ id: 'collection-saved', title: 'Saved', folders: [{ id: 'f1', title: 'One', catalogSources: [] }] }],
  };
  const app = express();
  mountCollectionsRoutes(app, { resolveConfig: async () => config });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  try {
    const base = `http://127.0.0.1:${server.address().port}/tok-disabled/collections.json`;
    const normal = await (await fetch(base)).json();
    assert.deepEqual(normal.map((c) => c.id), ['collection-saved'], 'only saved collections are served');
    const owned = await (await fetch(`${base}?owned_only=1`)).json();
    assert.deepEqual(owned, [], 'internal owned-only fetch has nothing to build');
  } finally { server.close(); }
});

test('an enabled Movie Collections marker serves the owned franchise collection despite a stale opt-out', async () => {
  const config = {
    provider: 'torbox', torboxApiKey: 'tb-synthetic-3', tmdbApiKey: 'tmdb-synthetic',
    catalogFranchises: false,
    collections: [{ id: 'collection-saved', title: 'Saved', folders: [{ id: 'f1', title: 'One', catalogSources: [] }] }],
    collectionHomeRows: [{
      id: 'native-franchise-collection', title: 'LeLibrary Movie Collections', enabled: true, order: 0,
      _nativeFranchiseCollection: true, source: { catalogId: 'torbox-collections', type: 'movie' },
    }],
  };
  franchise.cacheCollections(providers.getUserKey(config), 'en-US', [
    { id: 'torbox:collection:test-key', name: 'Toy Story Collection', collectionId: 10194, videos: [] },
  ]);
  const app = express();
  mountCollectionsRoutes(app, { resolveConfig: async () => config });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  try {
    const base = `http://127.0.0.1:${server.address().port}/tok-enabled/collections.json`;
    // The first call registers the token without starting a background build.
    const owned = await (await fetch(`${base}?owned_only=1`)).json();
    assert.deepEqual(owned.map((c) => c.id), [LIBRARY_COLLECTION_ID]);
    const normal = await (await fetch(base)).json();
    assert.deepEqual(normal.map((c) => c.id), ['collection-saved', LIBRARY_COLLECTION_ID]);
  } finally { server.close(); }
});
