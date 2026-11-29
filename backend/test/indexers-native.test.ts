// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');

const rarbg = require('../src/streams/indexers/therarbg.ts');
const lime = require('../src/streams/indexers/limetorrents.ts');
const btdig = require('../src/streams/indexers/bitdig.ts');
const td = require('../src/streams/indexers/torrentdownloads.ts');
const indexers = require('../src/streams/indexers/index.ts');
const { ADDON_LIST, NATIVE_INDEXER_IDS } = require('../src/streams/streamAddons.ts');

const HASH = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';

test('TheRARBG parses JSON rows and drops bad hashes', () => {
  const hits = rarbg.parseHits({ results: [
    { h: HASH.toUpperCase(), n: 'Some Release 2024', se: 50, s: 123456 },
    { h: 'not-a-hash', n: 'Junk' },
    { h: HASH, n: '' },
  ] });
  assert.equal(hits.length, 1);
  assert.equal(hits[0].hash, HASH);
  assert.equal(hits[0].seeders, 50);
  assert.equal(hits[0].size, 123456);
  assert.equal(hits[0].tracker, 'TheRARBG');
});

test('TheRARBG builds title/year and episode queries', () => {
  assert.equal(rarbg.buildQuery({ title: 'Dune', year: '2021' }), 'Dune 2021');
  assert.equal(rarbg.buildQuery({ title: 'Show', type: 'series', season: 2, episode: 3 }), 'Show S02E03');
  assert.equal(rarbg.buildQuery({}), null);
});

test('LimeTorrents reads the infohash from the row mirror link', () => {
  const html = `<div class="tt-name"><a href="http://itorrents.net/torrent/${HASH.toUpperCase()}.torrent?title=Thing" rel="nofollow" class="csprite_dl14"></a><a href="/Thing-torrent-1.html">Thing 1080p</a></div>`;
  const hits = lime.parseHits(html);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].hash, HASH);
  assert.equal(hits[0].name, 'Thing 1080p');
});

test('BTDIG parses result blocks, magnets and unescapes entities', () => {
  const html = `<div class="one_result" style="display:table-row"><div class="torrent_name" style="display:table-cell"><a href="/x/y">Release One</a></div>`
    + `<div class="torrent_magnet"><div class="fa fa-magnet"><a href="magnet:?xt=urn:btih:${HASH}&amp;dn=Release+One">m</a></div></div></div>`;
  const hits = btdig.parseHits(html);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].hash, HASH);
  assert.equal(hits[0].name, 'Release One');
  assert.match(hits[0].magnetUrl, new RegExp(`btih:${HASH}`));
  assert.ok(hits[0].magnetUrl.includes('&dn='), 'entity unescaped');
});

test('TorrentDownloads reads list rows and detail magnets', () => {
  const list = td.parseList('<a href="/torrent/1663471387/Some-Release">Some Release 720p</a>');
  assert.deepEqual(list, [{ path: '/torrent/1663471387/Some-Release', name: 'Some Release 720p' }]);
  const detail = td.parseDetail(`<title>Some Release 720p - Torrent Downloads - download free torrents!</title><a href="magnet:?xt=urn:btih:${HASH.toUpperCase()}">m</a>`);
  assert.equal(detail.hash, HASH);
});

test('the marketplace lists every new native source', () => {
  for (const id of ['therarbg', 'limetorrents', 'bitdig', 'torrentdownloads']) {
    assert.ok(NATIVE_INDEXER_IDS.includes(id), id);
    assert.ok(ADDON_LIST.some((a) => a.id === id && a.kind === 'native'), id);
  }
  assert.deepEqual(indexers.SOURCE_IDS.sort(), ['bitdig', 'limetorrents', 'nyaa', 'piratebay', 'therarbg', 'torrentdownloads', 'yts'].sort());
});

test('new sources fail closed with no media or providers', async () => {
  for (const id of ['therarbg', 'limetorrents', 'bitdig', 'torrentdownloads']) {
    assert.deepEqual(await indexers.fetchIndexerStreams(id, {}, ['torbox'], 't', 'https://qa.invalid'), [], id);
  }
});

export interface NativeIndexersTestModule {};
