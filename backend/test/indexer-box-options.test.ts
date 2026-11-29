// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');

const { applyIndexerBoxOptions, keepsBuiltInSource, releaseKey } = require('../src/streams/streamAddons.ts');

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

test('search built-in indexers off skips built-ins but keeps community and boxes', () => {
  const off = { searchBuiltInIndexers: false };
  for (const id of ['knaben', 'piratebay', 'therarbg', 'nyaa', 'limetorrents', 'bitdig', 'torrentdownloads', 'yts']) {
    assert.equal(keepsBuiltInSource(off, id), false, id);
  }
  for (const id of ['torrentio', 'comet', 'indexer-1', 'custom-1']) {
    assert.equal(keepsBuiltInSource(off, id), true, id);
  }
  const on = {};
  assert.equal(keepsBuiltInSource(on, 'knaben'), true);
});

test('release keys ignore the provider label and keep the size', () => {
  assert.equal(releaseKey({ name: 'Film [TORBOX]', behaviorHints: { filename: 'Film.mkv', videoSize: 10 } }),
    releaseKey({ name: 'Film [KNABEN]', behaviorHints: { filename: 'Film.mkv', videoSize: 10 } }));
  assert.notEqual(releaseKey(row('Film.mkv', 10)), releaseKey(row('Film.mkv', 20)));
});

export interface BoxOptionsTestModule {};
