// @ts-nocheck
// Regression suite for issue #38: saved playback filters must never erase
// external results they cannot classify.
//
// The 6.3.0 include filters dropped any row whose codec/HDR/audio/quality tag
// could not be read, and treated a missing HDR tag as "not SDR". A saved
// SDR/HDR/DV/HDR10 set therefore emptied every ordinary 1080p episode while a
// few HDR films survived. These tests pin three things:
//
//   1. every chip the setup UI offers is actually matchable by the detector,
//   2. an include set only drops a value that was positively detected, and
//   3. the discovery pipeline still applies the filters to external rows.
//
// If a future filter change makes an ordinary release disappear again, this
// file fails before a user has to report it.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const {
  applyStreamFilters,
  buildDiscoveryStreams,
  discoveryStreamKeyParts,
  savedStreamFilters,
} = require('../src/catalog/discovery.ts');

const FRONTEND = path.join(__dirname, '..', '..', 'frontend', 'src', 'features', 'setup');

// The setup UI is TypeScript with path aliases, so its chip arrays are read as
// source (same approach as content-filters-agreement.test.ts). Renaming a chip
// here means renaming it in the UI, which is the point.
function frontendArray(file, name) {
  const source = readFileSync(path.join(FRONTEND, file), 'utf8');
  const match = new RegExp(`export const ${name} = \\[([^\\]]*)\\]`).exec(source);
  assert.ok(match, `${name} not found in ${file}`);
  return [...match[1].matchAll(/'([^']+)'/g)].map((entry) => entry[1]);
}

const ALL_RES = frontendArray('full/FilterSets.tsx', 'ALL_RES');
const ALL_QUAL = frontendArray('full/FilterSets.tsx', 'ALL_QUAL');
const ALL_SRC = frontendArray('full/FilterSets.tsx', 'ALL_SRC');
const ALL_CODECS = frontendArray('partial/FilterMediaSets.tsx', 'ALL_CODECS');
const ALL_HDR = frontendArray('partial/FilterMediaSets.tsx', 'ALL_HDR');
const ALL_AUDIO = frontendArray('partial/FilterMediaSets.tsx', 'ALL_AUDIO');
const ALL_AUDIO_LANGUAGES = frontendArray('partial/FilterMediaSets.tsx', 'ALL_AUDIO_LANGUAGES');

const row = (filename) => ({ name: filename, behaviorHints: { filename }, url: `https://example.com/${encodeURIComponent(filename)}` });

// One realistic release name per chip value.
const RES_SAMPLE = { '4K': '2160p', '2K': '1440p', '1080p': '1080p', '720p': '720p', '480p': '480p', '360p': '360p', '240p': '240p' };
const CODEC_SAMPLE = { AV1: 'AV1', HEVC: 'HEVC', AVC: 'H 264', XviD: 'XviD' };
const HDR_SAMPLE = { 'Dolby Vision': 'DV', 'HDR10+': 'HDR10+', HDR10: 'HDR10', HDR: 'HDR', SDR: '' };
const AUDIO_SAMPLE = {
  'TrueHD Atmos': 'TrueHD.Atmos', 'TrueHD': 'TrueHD', 'DTS-HD MA': 'DTS-HD.MA', 'DTS-HD': 'DTS-HD',
  'DTS': 'DTS', 'Atmos': 'Atmos', 'DD+ 5.1': 'DDP5.1', 'DD 5.1': 'DD5.1', 'AAC': 'AAC', 'FLAC': 'FLAC',
};
const AUDIO_LANGUAGE_SAMPLE = {
  Russian: 'RUS', Ukrainian: 'UKR', Spanish: 'Spanish', French: 'French', German: 'German',
  Italian: 'Italian', Portuguese: 'Portuguese', Hindi: 'Hindi', Chinese: 'Chinese',
  Japanese: 'Japanese', Korean: 'Korean', Arabic: 'Arabic', Polish: 'Polish',
  Turkish: 'Turkish', Dutch: 'Dutch', English: 'English',
};
const token = (value) => value.replace(/\s+/g, '.');

// The release this issue was reported against: a normal 1080p SDR WEB-DL with
// no HDR word anywhere in the name.
const ORDINARY = 'Show.S03E01.1080p.AMZN.WEB-DL.DDP5.1.H.264-GROUP';

test('every resolution chip the UI offers is matchable', () => {
  for (const value of ALL_RES) {
    const sample = `Show.S03E01.${RES_SAMPLE[value]}.WEB-DL-GROUP`;
    assert.equal(applyStreamFilters([row(sample)], { resolutions: [value] }).length, 1, value);
  }
  // A narrower resolution set still filters.
  assert.equal(applyStreamFilters([row(ORDINARY)], { resolutions: ['4K'] }).length, 0);
});

test('every quality and source chip the UI offers is matchable', () => {
  for (const value of ALL_QUAL) {
    const sample = `Show.S03E01.1080p.${token(value)}-GROUP`;
    assert.equal(applyStreamFilters([row(sample)], { includeQualities: [value] }).length, 1, value);
  }
  for (const value of ALL_SRC) {
    const sample = `Show.S03E01.1080p.${token(value)}-GROUP`;
    assert.equal(applyStreamFilters([row(sample)], { includeSources: [value] }).length, 1, value);
  }
  assert.equal(applyStreamFilters([row(ORDINARY)], { includeQualities: ['CAM'] }).length, 0);
});

test('every codec chip is matchable, including spaced and dotted spellings', () => {
  for (const value of ALL_CODECS) {
    const sample = `Show.S03E01.1080p.${CODEC_SAMPLE[value]}-GROUP`;
    assert.equal(applyStreamFilters([row(sample)], { codecs: [value] }).length, 1, value);
  }
  // A detected, non-included codec is still dropped both ways.
  const avc = row('Show.S03E01.1080p.H.264-GROUP');
  const hevc = row('Show.S03E01.1080p.x265-GROUP');
  assert.deepEqual(applyStreamFilters([avc, hevc], { codecs: ['HEVC'] }), [hevc]);
  assert.deepEqual(applyStreamFilters([avc, hevc], { codecs: ['AVC'] }), [avc]);
});

test('every HDR chip is matchable and no tag means SDR', () => {
  for (const value of ALL_HDR) {
    const sample = `Show.S03E01.2160p.${token(HDR_SAMPLE[value] || 'SDR')}-GROUP`.replace('.SDR-', '-');
    assert.equal(applyStreamFilters([row(sample)], { hdr: [value] }).length, 1, value);
  }
  // Untagged is SDR: the full set and SDR itself keep it, an HDR-only choice
  // drops it.
  assert.equal(applyStreamFilters([row(ORDINARY)], { hdr: [...ALL_HDR] }).length, 1);
  assert.equal(applyStreamFilters([row(ORDINARY)], { hdr: ['SDR'] }).length, 1);
  for (const value of ['HDR10', 'HDR', 'Dolby Vision', 'HDR10+']) {
    assert.equal(applyStreamFilters([row(ORDINARY)], { hdr: [value] }).length, 0, `${value} should drop an SDR release`);
  }
  assert.equal(applyStreamFilters([row(ORDINARY)], { hdr: ALL_HDR.filter((v) => v !== 'SDR') }).length, 0);
});

test('every audio chip is matchable and untagged audio passes', () => {
  for (const value of ALL_AUDIO) {
    const sample = `Show.S03E01.1080p.${AUDIO_SAMPLE[value]}-GROUP`;
    assert.equal(applyStreamFilters([row(sample)], { audio: [value] }).length, 1, value);
  }
  assert.equal(applyStreamFilters([row(ORDINARY)], { audio: ['Atmos'] }).length, 0);
  assert.equal(applyStreamFilters([row('Show.S03E01.1080p.WEB-GROUP')], { audio: ['Atmos'] }).length, 1);
});

test('every excluded audio language chip drops its positively tagged rows only', () => {
  for (const value of ALL_AUDIO_LANGUAGES) {
    const sample = `Show.S03E01.1080p.${AUDIO_LANGUAGE_SAMPLE[value]}.WEB-DL-GROUP`;
    assert.equal(applyStreamFilters([row(sample)], { excludeAudioLanguages: [value] }).length, 0, value);
    assert.equal(applyStreamFilters([row(sample)], { excludeAudioLanguages: [] }).length, 1, value);
    assert.equal(applyStreamFilters([row(ORDINARY)], { excludeAudioLanguages: [value] }).length, 1, `${value}: unknown language passes`);
  }
  // Issue #40's concrete case: Russian voice-over/dub tags, including the
  // compact 2xVO/DVO forms and a title-line-only row.
  for (const sample of [
    'Film.2024.RUS.DUB.1080p.WEB-DL-GROUP',
    'Film.2024.2xDVO.1080p.WEB-DL-GROUP',
    'Film.2024.MVO.1080p.WEB-DL-GROUP',
    'Film.2024.Russian.1080p.WEB-DL-GROUP',
  ]) {
    assert.equal(applyStreamFilters([row(sample)], { excludeAudioLanguages: ['Russian'] }).length, 0, sample);
  }
  const titleOnly = { name: 'Addon\n1080p', title: 'Film 2024 RUS DUB 1080p', behaviorHints: {} };
  assert.equal(applyStreamFilters([titleOnly], { excludeAudioLanguages: ['russian'] }).length, 0, 'title-line tags count and casing is forgiving');
  assert.equal(applyStreamFilters([titleOnly], { excludeAudioLanguages: ['Spanish'] }).length, 1, 'a different language is not excluded');
});

test('an ordinary 1080p SDR release survives every filter set at its full selection', () => {
  const fullSelections = [
    { resolutions: [...ALL_RES] },
    { includeQualities: [...ALL_QUAL] },
    { includeSources: [...ALL_SRC] },
    { codecs: [...ALL_CODECS] },
    { hdr: [...ALL_HDR] },
    { audio: [...ALL_AUDIO] },
    {
      resolutions: [...ALL_RES], includeQualities: [...ALL_QUAL], includeSources: [...ALL_SRC],
      codecs: [...ALL_CODECS], hdr: [...ALL_HDR], audio: [...ALL_AUDIO],
    },
  ];
  for (const filters of fullSelections) {
    assert.equal(applyStreamFilters([row(ORDINARY)], filters).length, 1, JSON.stringify(filters));
  }
});

test('every saved filter field reaches the filter object and the stream fingerprint', () => {
  const fields = [
    ['filterResolutions', { filterResolutions: ['4K'] }, 'resolutions'],
    ['filterQualities', { filterQualities: ['BluRay'] }, 'includeQualities'],
    ['filterSources', { filterSources: ['WEB-DL'] }, 'includeSources'],
    ['filterCodecs', { filterCodecs: ['HEVC'] }, 'codecs'],
    ['filterHdr', { filterHdr: ['HDR10'] }, 'hdr'],
    ['filterAudio', { filterAudio: ['Atmos'] }, 'audio'],
    ['filterExcludeAudioLanguages', { filterExcludeAudioLanguages: ['Russian'] }, 'excludeAudioLanguages'],
    ['filterResOrder', { filterResOrder: ['720p', '4K'] }, 'resolutionOrder'],
    ['filterMinSize', { filterMinSize: 5 }, 'minSizeGB'],
    ['filterMaxSize', { filterMaxSize: 5 }, 'maxSizeGB'],
    ['filterCachedOnly', { filterCachedOnly: true }, 'cachedOnly'],
    ['filterCachedStrict', { filterCachedStrict: true }, 'cachedOnlyStrict'],
  ];
  const base = discoveryStreamKeyParts({}).fmtFp;
  for (const [field, config, filterKey] of fields) {
    const filters = savedStreamFilters(config);
    assert.ok(filterKey in filters, `${field} is not translated into filters`);
    assert.notEqual(discoveryStreamKeyParts(config).fmtFp, base, `${field} does not change the stream fingerprint`);
  }
  // Sort, caps and preferred groups change the response too.
  for (const config of [
    { streamSort: 'size' },
    { maxPerResolution: { '1080p': 1 } },
    { preferredGroups: ['GROUP'] },
  ]) {
    assert.notEqual(discoveryStreamKeyParts(config).fmtFp, base, JSON.stringify(config));
  }
});

// The reporter's six real rows for Rings of Power S03E01 (prod log, issue #38).
const ISSUE_38_ROWS = [
  'The Lord of the Rings The Rings of Power S03E01 Marnûkh 1080p AMZN WEB-DL DDP5 1 Atmos H 264-playWEB EZTV',
  'The.Lord.of.the.Rings.The.Rings.of.Power.S03E01.1080p.WEBRip.AAC5.1.10bit.x265-Rapta',
  'The Lord of the Rings The Rings of Power S03E01 1080p HEVC x265-MeGusta EZTV',
  'The.Lord.of.the.Rings.The.Rings.of.Power.S03.Complete.1080p.WEBRip.10Bit.DDP5.1.x265-NeoNoir',
  'The Lord of the Rings The Rings of Power (2022) S03E01 720p hevc x265 [WD-13].mkv',
  'The Lord of the Rings The Rings of Power (2022) S03E01 720p hevc x265 [WD-13] mk..',
].map(row);

const ISSUE_38_FILTERS = {
  filterResolutions: [], filterResOrder: ['4K', '2K', '1080p', '720p', '480p', '360p', '240p'],
  filterQualities: [], filterSources: [],
  filterCodecs: ['AV1', 'HEVC', 'AVC'],
  filterHdr: ['SDR', 'HDR', 'Dolby Vision', 'HDR10'],
  filterAudio: [],
  filterMinSize: 0, filterMaxSize: 0,
  filterCachedOnly: false, filterCachedStrict: false,
};

test('issue #38: the reporter rows survive his exact filters through the discovery pipeline', async () => {
  const build = (config) => buildDiscoveryStreams({
    config: { streamAddons: ['torrentio'], ...config },
    tmdbApiKey: 'synthetic',
    type: 'series',
    id: 'tt7631058:3:1',
    lang: 'en-US',
    customStreams: [],
    userKey: null,
    externalAddons: ['torrentio'],
    requestPolicy: {},
    runtime: {
      imdbToTmdbCached: async () => ({ tmdbId: 84773 }),
      fetchExternalStreams: async () => ISSUE_38_ROWS.map((entry) => ({ ...entry })),
      applyStreamNotices: async (streams) => streams,
    },
  });

  const kept = await build(ISSUE_38_FILTERS);
  assert.equal(kept.streams.filter((stream) => stream.url).length, 6);
  assert.equal(kept.externalCount, 6);

  // His per-resolution caps still apply on top of the filters.
  const capped = await build({ ...ISSUE_38_FILTERS, maxPerResolution: { '4k': 1, '720p': 1, 'other': 1, '1080p': 5 } });
  assert.equal(capped.streams.filter((stream) => stream.url).length, 5);

  // And a narrow HDR choice still filters: the pipeline must keep applying it.
  const hdrOnly = await build({ ...ISSUE_38_FILTERS, filterHdr: ['HDR10'] });
  assert.equal(hdrOnly.streams.filter((stream) => stream.url).length, 0);
});

export interface StreamFilterRegressionTestModule {};
