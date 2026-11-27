// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');

const discovery = require('../src/catalog/discovery.ts');
const { parseStreamGroup, cleanPreferredGroups, normalizeResCaps, applyResolutionCaps, applyStreamSort, discoveryStreamKeyParts } = discovery;

test('parseStreamGroup reads scene suffixes and bracketed anime prefixes', () => {
  const row = (filename) => ({ behaviorHints: { filename } });
  assert.equal(parseStreamGroup(row('Show.S01E01.1080p.WEB-FLUX.mkv')), 'FLUX');
  assert.equal(parseStreamGroup(row('Show.S01E01.1080p.WEB-Ethel.mkv')), 'ETHEL');
  assert.equal(parseStreamGroup(row('[SubsPlease] Show - 01 (1080p).mkv')), 'SUBSPLEASE');
  assert.equal(parseStreamGroup(row('(Erai-raws) Show - 01 [1080p].mkv')), 'ERAI-RAWS');
  assert.equal(parseStreamGroup(row('Show.S01E01.1080p.WEB.mkv')), '');
  assert.equal(parseStreamGroup({}), '');
});

test('cleanPreferredGroups uppercases, dedupes and bounds', () => {
  assert.deepEqual(cleanPreferredGroups(['flux', ' ETHEL ', 'flux', '', null, 7]), ['FLUX', 'ETHEL', '7']);
  assert.deepEqual(cleanPreferredGroups('nope'), []);
  assert.equal(cleanPreferredGroups(Array.from({ length: 30 }, (_, i) => `G${i}`)).length, 20);
});

test('groups-first sort keeps owned first, then listed groups in order', () => {
  const row = (filename, extra = {}) => ({ behaviorHints: { filename }, url: filename, ...extra });
  const streams = [
    row('Other.2024.2160p.BluRay-GROUPX.mkv'),
    row('Film.2024.1080p.BluRay-KITSUNE.mkv'),
    row('Film.2024.720p.HDTV-FLUX.mkv'),
    row('Mine.2024.480p.WEB.mkv', { _owned: true }),
  ];
  const sorted = applyStreamSort(streams, 'owned-size', ['FLUX', 'KITSUNE']);
  assert.deepEqual(sorted.map((s) => s.url), [
    'Mine.2024.480p.WEB.mkv',
    'Film.2024.720p.HDTV-FLUX.mkv',
    'Film.2024.1080p.BluRay-KITSUNE.mkv',
    'Other.2024.2160p.BluRay-GROUPX.mkv',
  ]);
});

test('no groups configured leaves the current order untouched', () => {
  const row = (filename) => ({ behaviorHints: { filename }, url: filename });
  const streams = [row('B.2024.720p-FLUX.mkv'), row('A.2024.1080p-GROUPX.mkv')];
  const plain = applyStreamSort(streams, 'quality');
  const grouped = applyStreamSort(streams, 'quality', []);
  assert.deepEqual(grouped.map((s) => s.url), plain.map((s) => s.url));
});

test('resolution caps keep the first N externals per bucket, never owned', () => {
  const row = (filename, extra = {}) => ({ behaviorHints: { filename }, url: filename, ...extra });
  const streams = [
    row('O1.2024.1080p.mkv', { _owned: true }),
    row('A.2024.1080p-G1.mkv'),
    row('B.2024.1080p-G2.mkv'),
    row('C.2024.1080p-G3.mkv'),
    row('D.2024.2160p-G1.mkv'),
    row('E.2024.720p-G1.mkv'),
  ];
  const capped = applyResolutionCaps(streams, { '1080p': 2, '4k': 1 });
  assert.deepEqual(capped.map((s) => s.url), [
    'O1.2024.1080p.mkv',
    'A.2024.1080p-G1.mkv',
    'B.2024.1080p-G2.mkv',
    'D.2024.2160p-G1.mkv',
    'E.2024.720p-G1.mkv',
  ]);
  assert.deepEqual(applyResolutionCaps(streams, {}), streams);
  assert.deepEqual(applyResolutionCaps(streams, null), streams);
  assert.deepEqual(normalizeResCaps({ '4K': '2', junk: 5, other: 0 }), { '4k': 2 });
});

test('sort extras join the fingerprint only when set', () => {
  const plain = discoveryStreamKeyParts({}).fmtFp;
  const same = discoveryStreamKeyParts({ preferredGroups: [], maxPerResolution: {} }).fmtFp;
  assert.equal(same, plain);
  assert.notEqual(discoveryStreamKeyParts({ preferredGroups: ['FLUX'] }).fmtFp, plain);
  assert.notEqual(discoveryStreamKeyParts({ maxPerResolution: { '1080p': 4 } }).fmtFp, plain);
});

export interface StreamOrderingTestModule {};
