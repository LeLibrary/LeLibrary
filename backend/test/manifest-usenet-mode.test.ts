// @ts-nocheck
// Nuvio built-in Usenet mode: catalogues and metadata only. No library rows,
// no library search, no owned collections; discovery lib-* rows and the
// compact curated route remain.
const { test } = require('node:test');
const assert = require('node:assert/strict');

const { getConfiguredManifest } = require('../app.ts');
const { compileCollectionPlan } = require('../src/catalog/collection-plan.ts');
const { nuvioUsenetSpecials } = require('../../frontend/src/features/setup/shared/collection-doc.ts');

const BASE = 'http://localhost:7860';
const USENET = {
  nuvioUsenet: true,
  tmdbApiKey: 'tmdb-test',
  libraryCatalogs: ['new_latest_releases_movies', 'trending_imdb_top100_movies'],
};

function ids(manifest) {
  return manifest.catalogs.map((c) => c.id);
}

test('Nuvio Usenet mode advertises discovery rows, never library rows', () => {
  const m = getConfiguredManifest(BASE, USENET, { integration: 'nuvio' });
  const list = ids(m);
  assert.ok(list.includes('lib-new_latest_releases_movies'));
  assert.ok(list.includes('lib-trending_imdb_top100_movies'));
  assert.ok(!list.some((id) => /^torbox-(movies|series|anime)$/.test(id)), 'no library rows');
  assert.ok(!list.includes('torbox-collections'), 'no owned collections row');
  assert.ok(!list.includes('lelibrary-search-my-movies'), 'no owned search row');
  assert.ok(!list.includes('lelibrary-search-my-series'), 'no owned search row');
  assert.ok(list.includes('lelibrary-search-movies'), 'global TMDB search stays');
});

test('Nuvio Usenet mode hides library rows even when provider keys are stored', () => {
  const m = getConfiguredManifest(BASE, {
    ...USENET,
    provider: 'torbox',
    torboxApiKey: 'tb-test',
  }, { integration: 'nuvio' });
  const list = ids(m);
  assert.ok(!list.includes('torbox-movies'), 'no library movie row');
  assert.ok(!list.includes('torbox-series'), 'no library series row');
  assert.ok(!list.includes('torbox-anime'), 'no library anime row');
});

test('Nuvio Usenet mode keeps discovery folder sources through the compact route', () => {
  const m = getConfiguredManifest(BASE, USENET, {
    integration: 'nuvio',
    collectionRefs: ['genre_action_movies', 'decade_2020s_movies'],
  });
  const list = ids(m);
  assert.ok(list.includes('lelibrary-curated-movie'), 'compact discovery folder route');
  assert.ok(!list.includes('lib-genre_action_movies'), 'folder sources use the compact route');
  assert.ok(!list.some((id) => /^torbox-(movies|series)$/.test(id)), 'still no library rows');
});

test('Stremio gets discovery rows individually', () => {
  const m = getConfiguredManifest(BASE, USENET, {
    integration: 'stremio',
    collectionRefs: ['genre_action_movies'],
  });
  const list = ids(m);
  assert.ok(list.includes('lib-genre_action_movies'));
  assert.ok(!list.includes('torbox-movies'));
});


test('the Specials collection compiles to discovery folders and Favourites rows', () => {
  const doc = nuvioUsenetSpecials(BASE);
  const plan = compileCollectionPlan({
    collections: [doc], homeRows: [], sources: [], externalSources: [],
    manifestId: 'community.lelibrary.selfhosted', integration: 'nuvio', hideAnime: false,
  });
  const m = getConfiguredManifest(BASE, USENET, {
    integration: 'nuvio',
    collectionRefs: plan.folderLibraryIds,
    userListRows: plan.userListRows,
  });
  const list = ids(m);
  assert.ok(list.includes('lelibrary-curated-movie'), 'discovery movie folders');
  assert.ok(list.includes('lelibrary-curated-series'), 'discovery series folders');
  assert.ok(list.includes('lelibrary-user-favourites-movie'), 'Favourites movie row');
  assert.ok(list.includes('lelibrary-user-favourites-series'), 'Favourites series row');
  assert.ok(!list.some((id) => /^torbox-(movies|series|anime)$/.test(id)), 'no library rows');
});
