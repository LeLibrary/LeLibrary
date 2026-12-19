// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');

const { applyIndexerBoxOptions, releaseKey, markRowCacheStatus, wantsCacheStatus, knabenQuery } = require('../src/streams/streamAddons.ts');

const row = (filename, size = 0) => ({ name: filename, behaviorHints: { filename, videoSize: size } });

test('fallback-only boxes are skipped when a higher priority source answered', () => {
  const config = { customIndexers: [{ id: 'indexer-1', name: 'Hydra', type: 'nzbhydra', fallbackOnly: true }] };
  const ids = ['torrentio', 'indexer-1'];
  const withResults = [[row('Above.mkv')], [row('Fallback.mkv')]];
  assert.deepEqual(applyIndexerBoxOptions(ids, withResults, config).map((s) => s.name), ['Above.mkv']);

  const emptyAbove = [[], [row('Fallback.mkv')]];
  assert.deepEqual(applyIndexerBoxOptions(ids, emptyAbove, config).map((s) => s.name), ['Fallback.mkv']);
});

test('hide repeated releases drops a duplicate from the box, keeps unique rows', () => {
  const config = { customIndexers: [{ id: 'indexer-2', name: 'Jackett', type: 'jackett', hideRepeated: true }] };
  const ids = ['torrentio', 'indexer-2'];
  const responses = [
    [row('Same.Release.1080p.mkv', 1000)],
    [row('Same.Release.1080p.mkv', 1000), row('Unique.Release.mkv', 500)],
  ];
  assert.deepEqual(applyIndexerBoxOptions(ids, responses, config).map((s) => s.name), ['Same.Release.1080p.mkv', 'Unique.Release.mkv']);
});

test('without the options every row is kept in priority order', () => {
  const config = { customIndexers: [{ id: 'indexer-1', name: 'Hydra', type: 'nzbhydra' }] };
  const ids = ['torrentio', 'indexer-1'];
  const responses = [[row('A.mkv')], [row('A.mkv'), row('B.mkv')]];
  assert.equal(applyIndexerBoxOptions(ids, responses, config).length, 3);
});

test('own indexer rows get cache status with a cached filter; community rows always verify', async () => {
  const hash = 'c'.repeat(40);
  const rows = [{ name: 'Knaben row', _debridProviderId: 'premiumize', _infoHash: hash }];
  assert.equal(wantsCacheStatus({}), false);
  assert.equal(wantsCacheStatus({ filterCachedStrict: true }), true);
  assert.equal(wantsCacheStatus({ streamFilters: { cachedOnly: true } }), true);

  // No cached filter: no provider call, no flag.
  const untouched = await markRowCacheStatus('knaben', [{ ...rows[0] }], { pmApiKey: 'synthetic' });
  assert.equal('isCached' in untouched[0], false);

  const cacheStatus = require('../src/providers/cache-status.ts');
  const original = cacheStatus.checkCacheStatus;
  let calls = 0;
  cacheStatus.checkCacheStatus = async () => {
    calls += 1;
    return new Map([[`premiumize:${hash}`, true]]);
  };
  try {
    const marked = await markRowCacheStatus('knaben', [{ ...rows[0] }], { pmApiKey: 'synthetic', filterCachedStrict: true });
    assert.equal(marked[0].isCached, true);
    // Community addons are verified even without a cached filter, so a false
    // addon marker cannot survive as cached (or uncached).
    const community = await markRowCacheStatus('torrentio', [{ ...rows[0], name: '[PM+] Torrentio\n1080p' }], { pmApiKey: 'synthetic' });
    assert.equal(community[0].isCached, true);
    assert.equal(calls, 2);
  } finally {
    cacheStatus.checkCacheStatus = original;
  }
});

test('Knaben episode queries never carry the year', () => {
  // v2 returns nothing for "Title 2022 S01E02"; the code alone answers.
  assert.equal(knabenQuery('series', 'Severance', '2022', 1, 2), 'Severance S01E02');
  assert.equal(knabenQuery('series', 'The Last of Us', '2023', 4, 10), 'The Last of Us S04E10');
  assert.equal(knabenQuery('movie', 'The Matrix', '1999', undefined, undefined), 'The Matrix 1999');
  assert.equal(knabenQuery('movie', 'The Matrix', '', undefined, undefined), 'The Matrix');
  assert.equal(knabenQuery('series', '', '2008', 1, 1), '');
});

test('release keys ignore the provider label and keep the size', () => {
  assert.equal(releaseKey({ name: 'Film [TORBOX]', behaviorHints: { filename: 'Film.mkv', videoSize: 10 } }),
    releaseKey({ name: 'Film [KNABEN]', behaviorHints: { filename: 'Film.mkv', videoSize: 10 } }));
  assert.notEqual(releaseKey(row('Film.mkv', 10)), releaseKey(row('Film.mkv', 20)));
});

export interface BoxOptionsTestModule {};
