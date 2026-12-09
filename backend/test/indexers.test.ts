// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');

const { parseHits, buildQuery } = require('../src/streams/indexers/thepiratebay.ts');
const { parseMovies } = require('../src/streams/indexers/yts.ts');
const { parseRss, parseSize } = require('../src/streams/indexers/nyaa.ts');
const { parseResults, searchParams, normalizeBaseUrl } = require('../src/streams/indexers/torznab.ts');
const indexers = require('../src/streams/indexers/index.ts');
const rarbg = require('../src/streams/indexers/therarbg.ts');
const { needsWholeTitleMatch, hitMatchesTitle, hitMatchesEpisode, hitMatchesImdb } = require('../src/streams/indexers/title-match.ts');
const streamAddons = require('../src/streams/streamAddons.ts');

test('Pirate Bay parses apibay rows and drops bad hashes', () => {
  const good = 'b'.repeat(40);
  const hits = parseHits([
    { info_hash: good.toUpperCase(), name: 'Some Release 2024', size: '1234', seeders: '7' },
    { info_hash: 'not-a-hash', name: 'Junk' },
    { info_hash: good, name: '' },
  ]);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].hash, good);
  assert.equal(hits[0].tracker, 'The Pirate Bay');
  assert.equal(hits[0].seeders, 7);
});

test('Pirate Bay builds title/year and series episode queries', () => {
  assert.equal(buildQuery({ title: 'Dune', year: '2021' }), 'Dune 2021');
  assert.equal(buildQuery({ title: 'Show', type: 'series', season: 2, episode: 3 }), 'Show S02E03');
  assert.equal(buildQuery({}), null);
});

test('TheRARBG keeps the year out of an episode query (issue #33)', () => {
  // "12 12 12 2026 S01E02" matched anything containing "12" (anime releases).
  assert.equal(
    rarbg.buildQuery({ title: '12 12 12', type: 'series', season: 1, episode: 2, year: '2026' }),
    '12 12 12 S01E02',
  );
  // Films keep the year: it separates remakes.
  assert.equal(rarbg.buildQuery({ title: 'Dune', year: '2021' }), 'Dune 2021');
  assert.equal(rarbg.buildQuery({}), null);
});

test('TheRARBG keeps the IMDb id it reports so wrong shows can be dropped', () => {
  const hits = rarbg.parseHits({ results: [
    { n: 'Doc (2025) 1080p', h: 'a'.repeat(40), i: 'tt40548584' },
    { n: 'Doc Nelle Tue Mani S03E10', h: 'b'.repeat(40), i: 'tt11876490' },
    { n: 'Doc S03E10', h: 'c'.repeat(40) },
  ] });
  assert.deepEqual(hits.map((hit) => hit.imdbId), ['tt40548584', 'tt11876490', undefined]);
});

test('the apibay empty-result sentinel never becomes a stream', () => {
  const hits = parseHits([
    { id: '0', name: 'No results returned', info_hash: '0'.repeat(40), size: '0', seeders: '0' },
    { id: '5', name: 'Real Release 2024', info_hash: 'd'.repeat(40), size: '10', seeders: '2' },
  ]);
  assert.deepEqual(hits.map((hit) => hit.name), ['Real Release 2024']);
});

test('a numeric title only keeps releases that carry it whole', () => {
  assert.equal(needsWholeTitleMatch('12 12 12'), true);
  assert.equal(needsWholeTitleMatch('1923'), true);
  assert.equal(needsWholeTitleMatch('The Matrix'), false);
  // Unicode-only titles have nothing to compare, so they are left alone.
  assert.equal(needsWholeTitleMatch('君の名は。'), false);

  assert.equal(hitMatchesTitle('12 12 12 S01E02 1080p WEB h264-ETHEL', '12 12 12'), true);
  assert.equal(hitMatchesTitle('12.12.12.S01E02.1080p.x265-ELiTE', '12 12 12'), true);
  assert.equal(hitMatchesTitle('Beastars S01E01 12 2020 WEB DL 1080p', '12 12 12'), false);
  assert.equal(hitMatchesTitle('Mashle Magic And Muscles S01E01 12 2023', '12 12 12'), false);
  // Normal titles are verified too (issue #35): TheRARBG answered a popular
  // page for The Gallerist, and every unrelated 2026 release reached the list.
  assert.equal(hitMatchesTitle('The Beast 2026 1080p HEVC NeoNoir', 'The Gallerist'), false);
  assert.equal(hitMatchesTitle('The Lord of the Rings The Rings of Power S01E01', 'The Gallerist'), false);
  assert.equal(hitMatchesTitle('The Gallerist 2026 1080p WEB-DL', 'The Gallerist'), true);
  assert.equal(hitMatchesTitle('The.Gallerist.2026.1080p.WEBRip.x265', 'The Gallerist'), true);
  // A franchise title also matches by its subtitle (issue #38): releases for
  // The Rings of Power use the subtitle, not the full Lord of the Rings name.
  assert.equal(hitMatchesTitle('The.Rings.of.Power.S03E01.1080p', 'The Lord of the Rings: The Rings of Power'), true);
  assert.equal(hitMatchesTitle('The.Fellowship.of.the.Ring.2001.1080p', 'The Lord of the Rings: The Fellowship of the Ring'), true);
  assert.equal(hitMatchesTitle('Strange.New.Worlds.S01E01.1080p', 'Star Trek: Strange New Worlds'), true);
  assert.equal(hitMatchesTitle('The.Beast.2026.1080p', 'The Gallerist'), false);
  // A multi-word title needs every distinctive word, not just one.
  assert.equal(hitMatchesTitle('The.Lord.of.the.Rings.S01E01', 'The Lord of the Rings'), true);
  // Anime titles are often romaji while metadata is English: never drop them.
  assert.equal(hitMatchesTitle('Shingeki no Kyojin S01E01', 'Attack on Titan', true), true);
  // A short title is a whole word, not a substring: "Doc" is not "Doctor".
  assert.equal(hitMatchesTitle('The.Good.Doctor.S03E10.1080p', 'Doc'), false);
  assert.equal(hitMatchesTitle('Doctor Who 2005 S03E10', 'Doc'), false);
  assert.equal(hitMatchesTitle('DOC Nelle Tue Mani S03E10', 'Doc'), true);
});

test('an episode request only keeps that episode or a pack that covers it', () => {
  assert.equal(hitMatchesEpisode('Doc.S03E10.1080p.WEB', 3, 10), true);
  assert.equal(hitMatchesEpisode('Doc.3x10.1080p', 3, 10), true);
  assert.equal(hitMatchesEpisode('Doc S03E09 1080p', 3, 10), false);
  assert.equal(hitMatchesEpisode('Doc S02E10 1080p', 3, 10), false);
  assert.equal(hitMatchesEpisode('Doc.S03E01-E09.WEBRip', 3, 10), false);
  assert.equal(hitMatchesEpisode('Doc.S03E05-E11.WEBRip', 3, 10), true);
  assert.equal(hitMatchesEpisode('Doc.S03.1080p.WEB', 3, 10), true);
  assert.equal(hitMatchesEpisode('Doc (2025) 1080p', 3, 10), false);
  // A film is never episode-filtered.
  assert.equal(hitMatchesEpisode('Doc (2025) 1080p', undefined, undefined), true);
});

test('an index that reports an IMDb id is held to it', () => {
  assert.equal(hitMatchesImdb('tt40548584', 'tt40548584'), true);
  assert.equal(hitMatchesImdb('tt11876490', 'tt40548584'), false);
  assert.equal(hitMatchesImdb(undefined, 'tt40548584'), true);
  assert.equal(hitMatchesImdb('tt40548584', undefined), true);
});

test('Nyaa is never asked for a normal film or show', async () => {
  const started = Date.now();
  const streams = await streamAddons.startExternalStreams(
    ['nyaa'], { provider: 'premiumize', pmApiKey: 'synthetic' }, 'series', 'tt32375763:1:2', 5000,
    { knabenMetadata: Promise.resolve({ title: '12 12 12', year: '2026' }), season: 1, episode: 2, token: 't', origin: 'https://qa.invalid' },
  ).promise;
  assert.deepEqual(streams, []);
  assert.ok(Date.now() - started < 1000, 'no request was made');
});

test('YTS prefers the exact IMDb match and flattens torrent hashes', () => {
  const hash = 'c'.repeat(40);
  const payload = { data: { movies: [
    { title_english: 'Other Film', year: 2020, imdb_code: 'tt0000001', torrents: [{ hash, quality: '720p', seeds: 5, size_bytes: '800000000' }] },
    { title_english: 'Wanted Film', year: 2024, imdb_code: 'tt1234567', torrents: [{ hash, quality: '1080p', seeds: 50, size_bytes: '1800000000' }] },
  ] } };
  const hits = parseMovies(payload, 'tt1234567');
  assert.ok(hits.length >= 1);
  assert.equal(hits[0].name, 'Wanted Film (2024) [1080p]');
  assert.equal(hits[0].tracker, 'YTS');
});

test('YTS skips series and empty titles', async () => {
  assert.deepEqual(await require('../src/streams/indexers/yts.ts').fetchYts({ title: 'Show', type: 'series' }), []);
});

test('Nyaa parses RSS infohashes and sizes', () => {
  const hash = 'd'.repeat(40);
  const xml = `<rss xmlns:nyaa="https://nyaa.si/xmlns/nyaa" version="2.0"><channel><item>`
    + `<title>Some Anime 1080p</title><nyaa:infoHash>${hash}</nyaa:infoHash>`
    + `<nyaa:seeders>12</nyaa:seeders><nyaa:size>1.4 GiB</nyaa:size></item></channel></rss>`;
  const hits = parseRss(xml);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].size, 1503238554);
  assert.equal(hits[0].seeders, 12);
  assert.equal(parseSize('800 MiB'), 838860800);
  assert.equal(parseSize('nonsense'), undefined);
});

test('Torznab parses attrs and builds tvsearch params', () => {
  const hash = 'e'.repeat(40);
  const xml = `<rss version="2.0"><channel><item><title>Box Release</title><size>12345</size>`
    + `<torznab:attr name="infohash" value="${hash}"/><torznab:attr name="seeders" value="9"/>`
    + `</item></channel></rss>`;
  const hits = parseResults(xml);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].seeders, 9);
  const params = searchParams({ title: 'Show', type: 'series', season: 1, episode: 2, imdbId: 'tt123' });
  assert.equal(params.t, 'tvsearch');
  assert.equal(params.season, '1');
  assert.equal(params.imdbid, '123');
  assert.equal(normalizeBaseUrl('http://box.local:9117'), null);
  assert.ok(normalizeBaseUrl('https://box.example.com/jackett') instanceof URL);
});

test('Native indexer rows carry the generic play URL and provider copies', () => {
  const hash = 'f'.repeat(40);
  const rows = indexers.buildRows('piratebay', [{ hash, name: 'Hit', seeders: 3 }], ['torbox', 'realdebrid'], 'tok', 'https://qa.invalid/');
  assert.equal(rows.length, 2);
  assert.match(rows[0].url, new RegExp(`/indexer/play/piratebay/torbox/${hash}\\.json`));
  assert.equal(rows[0]._sourceAddonId, 'piratebay');
  assert.equal(rows[1]._debridProviderId, 'realdebrid');
  assert.equal(rows[0]._indexerSeeders, 3);
});

test('Marketplace lists the native sources with kinds', () => {
  // Knaben is a public index like the others: no separate "built-in" kind,
  // so the sheet never singles it out (issue #29 feedback).
  for (const id of ['piratebay', 'yts', 'nyaa', 'knaben']) {
    assert.ok(streamAddons.ADDON_LIST.some((a) => a.id === id && a.kind === 'native'), id);
  }
  assert.ok(streamAddons.ADDON_LIST.every((a) => a.kind !== 'builtin'));
  // Easynews is a Usenet source: it needs its own login, not a debrid key.
  for (const id of ['easynewsplus', 'easynewspp']) {
    assert.ok(streamAddons.ADDON_LIST.some((a) => a.id === id && a.kind === 'usenet'), id);
  }
  assert.ok(streamAddons.ADDON_LIST.some((a) => a.id === 'torrentio' && a.kind === 'community'));
  assert.deepEqual(streamAddons.NATIVE_INDEXER_IDS, ['piratebay', 'yts', 'nyaa', 'therarbg', 'limetorrents', 'bitdig', 'torrentdownloads']);
  assert.equal(streamAddons.indexerBoxSlot('indexer-2'), 2);
  assert.equal(streamAddons.indexerBoxSlot('custom-1'), null);
});

test('Native fetchers fail closed to empty lists', async () => {
  assert.deepEqual(await indexers.fetchIndexerStreams('piratebay', {}, [], 't', 'https://qa.invalid'), []);
  assert.deepEqual(await indexers.fetchIndexerStreams('nope', { title: 'x' }, ['torbox'], 't', 'https://qa.invalid'), []);
  assert.deepEqual(await indexers.fetchBoxStreams(null, null, {}, [], '', ''), []);
});

export interface IndexersTestModule {};
