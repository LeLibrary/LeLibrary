// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');

const { applyStreamFilters, applyStreamSort, discoveryStreamKeyParts, savedStreamFilters } = require('../src/catalog/discovery.ts');

const cached = { isCached: true, behaviorHints: { filename: 'Film.2024.1080p.WEB.mkv' }, name: 'Film [TORBOX]' };
const uncached = { isCached: false, behaviorHints: { filename: 'Film.2024.1080p.WEB.mkv' }, name: 'Film [TORBOX]' };
const unknown = { behaviorHints: { filename: 'Film.2024.1080p.WEB.mkv' }, name: 'Film [KNABEN]' };

test('cached-only drops positively uncached rows but keeps unknown ones', () => {
  const kept = applyStreamFilters([cached, uncached, unknown], { cachedOnly: true });
  assert.equal(kept.length, 2);
  assert.ok(kept.includes(cached) && kept.includes(unknown));
});

test('strict cached-only also drops unknown-status rows', () => {
  const kept = applyStreamFilters([cached, uncached, unknown], { cachedOnly: true, cachedOnlyStrict: true });
  assert.deepEqual(kept, [cached]);
});

test('provider tags in the addon name decide cache status (issue #29)', () => {
  // Torrentio/Meteor/Jackettio/AIOStreams: "[PM+] " cached, "[PM download] "
  // not. behaviorHints.filename exists, so the name must still be read.
  const torrentioCached = { name: '[PM+] Torrentio\n1080p', behaviorHints: { filename: 'Film.2024.1080p.WEB.mkv' } };
  const torrentioUncached = { name: '[PM download] Torrentio\n1080p', behaviorHints: { filename: 'Film.2024.1080p.WEB.mkv' } };
  const meteorP2P = { name: '[P2P] Meteor\n2160p', behaviorHints: { filename: 'Film.2024.2160p.mkv' } };
  const kept = applyStreamFilters([torrentioCached, torrentioUncached, meteorP2P], { cachedOnly: true, cachedOnlyStrict: true });
  assert.deepEqual(kept, [torrentioCached]);
  // Without strict, the unknown P2P row survives and only the uncached one goes.
  const loose = applyStreamFilters([torrentioCached, torrentioUncached, meteorP2P], { cachedOnly: true });
  assert.deepEqual(loose, [torrentioCached, meteorP2P]);
});

test('an uncached marker wins over the word CACHED inside it', () => {
  const marked = { name: 'Comet\nNot Cached 1080p', behaviorHints: { filename: 'Film.1080p.mkv' } };
  assert.deepEqual(applyStreamFilters([marked], { cachedOnly: true, cachedOnlyStrict: true }), []);
});

test('no cache flags keeps everything', () => {
  assert.equal(applyStreamFilters([cached, uncached, unknown], {}).length, 3);
});

test('saved filter fields are mapped into the filter object and fingerprint', () => {
  const config = {
    filterQualities: ['BluRay'], filterSources: ['WEB-DL'], filterCodecs: ['HEVC'],
    filterHdr: ['HDR10'], filterAudio: ['Atmos'], filterMinSize: 2,
    filterResOrder: ['1080p', '4K'],
  };
  const filters = savedStreamFilters(config);
  assert.deepEqual(filters.includeQualities, ['BluRay']);
  assert.deepEqual(filters.includeSources, ['WEB-DL']);
  assert.deepEqual(filters.codecs, ['HEVC']);
  assert.deepEqual(filters.hdr, ['HDR10']);
  assert.deepEqual(filters.audio, ['Atmos']);
  assert.equal(filters.minSizeGB, 2);
  assert.deepEqual(filters.resolutionOrder, ['1080p', '4K']);
  assert.notEqual(
    discoveryStreamKeyParts(config).fmtFp,
    discoveryStreamKeyParts({ ...config, filterCodecs: ['AV1'] }).fmtFp,
  );
});

test('saved quality/source presets keep real WEB-DL and BluRay files', () => {
  const webdl = { name: 'Film 2024 WEB-DL', behaviorHints: { filename: 'Film.2024.1080p.WEB-DL.DDP5.1.mkv' } };
  const bluray = { name: 'Film 2024 BluRay', behaviorHints: { filename: 'Film.2024.1080p.BluRay.REMUX.mkv' } };
  const cam = { name: 'Film 2024 CAM', behaviorHints: { filename: 'Film.2024.CAM.mkv' } };
  const best = savedStreamFilters({ filterQualities: ['BluRay REMUX', 'BluRay', 'WEB-DL', 'WEBRip'] });
  const kept = applyStreamFilters([webdl, bluray, cam], best);
  assert.deepEqual(kept, [webdl, bluray]);
  const noCam = savedStreamFilters({ filterSources: ['BluRay', 'WEB-DL', 'WEBRip'] });
  assert.equal(applyStreamFilters([webdl, bluray, cam], noCam).length, 2);
});

test('codec, HDR and audio include sets filter real filenames', () => {
  const hevc = { name: 'Film 2024 2160p HEVC HDR10 Atmos', behaviorHints: { filename: 'Film.2024.2160p.HEVC.HDR10.Atmos.mkv' } };
  const avc = { name: 'Film 2024 1080p AVC SDR AAC', behaviorHints: { filename: 'Film.2024.1080p.AVC.SDR.AAC.mkv' } };
  assert.deepEqual(applyStreamFilters([hevc, avc], { codecs: ['HEVC'] }), [hevc]);
  assert.deepEqual(applyStreamFilters([hevc, avc], { hdr: ['SDR'] }), [avc]);
  assert.deepEqual(applyStreamFilters([hevc, avc], { audio: ['Atmos'] }), [hevc]);
  // Empty sets mean all included, matching the filter chips.
  assert.equal(applyStreamFilters([hevc, avc], { codecs: [], hdr: [], audio: [] }).length, 2);
});

export interface StreamFiltersCachedTestModule {};

test('filters read the release name from the addon title when behaviorHints is missing', () => {
  // Torrentio/Comet rows often carry the release in `title` and leave
  // behaviorHints.filename empty. The 6.3 filter path fell back to the addon
  // name ("Torrentio"), so a saved quality/resolution/source filter dropped
  // every external row and only the cloud copy remained (issue #38).
  const torrentio = {
    name: 'Torrentio\n4K',
    title: 'Film.2024.1080p.BluRay.HEVC.HDR10.Atmos-GROUP\n👤 10 💾 8GB',
    url: 'https://example.com/film.mkv',
  };
  assert.deepEqual(applyStreamFilters([torrentio], savedStreamFilters({ filterQualities: ['BluRay'] })), [torrentio]);
  assert.deepEqual(applyStreamFilters([torrentio], savedStreamFilters({ filterResolutions: ['1080p'] })), [torrentio]);
  assert.deepEqual(applyStreamFilters([torrentio], savedStreamFilters({ filterSources: ['BluRay'] })), [torrentio]);
  assert.deepEqual(applyStreamFilters([torrentio], { codecs: ['HEVC'], hdr: ['HDR10'], audio: ['Atmos'] }), [torrentio]);
});

// The reporter's saved filter object and the six real rows the indexes returned
// for The Rings of Power S03E01 (issue #38, prod log 2026-12-09 18:49). Every
// row is SDR and none carries an "SDR" word, so the old HDR include gate threw
// all of them away and the title looked cloud-only.
const ISSUE_38_FILTERS = {
  resolutions: [], includeQualities: [], includeSources: [],
  codecs: ['AV1', 'HEVC', 'AVC'],
  hdr: ['SDR', 'HDR', 'Dolby Vision', 'HDR10'],
  audio: [],
  resolutionOrder: ['4K', '2K', '1080p', '720p', '480p', '360p', '240p'],
};
const ISSUE_38_ROWS = [
  'The Lord of the Rings The Rings of Power S03E01 Marnûkh 1080p AMZN WEB-DL DDP5 1 Atmos H 264-playWEB EZTV',
  'The.Lord.of.the.Rings.The.Rings.of.Power.S03E01.1080p.WEBRip.AAC5.1.10bit.x265-Rapta',
  'The Lord of the Rings The Rings of Power S03E01 1080p HEVC x265-MeGusta EZTV',
  'The.Lord.of.the.Rings.The.Rings.of.Power.S03.Complete.1080p.WEBRip.10Bit.DDP5.1.x265-NeoNoir',
  'The Lord of the Rings The Rings of Power (2022) S03E01 720p hevc x265 [WD-13].mkv',
  'The Lord of the Rings The Rings of Power (2022) S03E01 720p hevc x265 [WD-13] mk..',
].map((name) => ({ name, behaviorHints: { filename: name }, url: `https://example.com/${encodeURIComponent(name)}` }));

test('issue #38: the reporter filters keep real SDR WEB-DL episodes', () => {
  assert.equal(ISSUE_38_ROWS.length, 6);
  assert.deepEqual(applyStreamFilters(ISSUE_38_ROWS, ISSUE_38_FILTERS), ISSUE_38_ROWS);
});

test('an untagged release counts as SDR, and only HDR choices drop it', () => {
  const sdr = { name: 'Show S03E01 1080p WEB-DL', behaviorHints: { filename: 'Show.S03E01.1080p.WEB-DL.mkv' } };
  const hdr = { name: 'Show S03E01 2160p HDR10', behaviorHints: { filename: 'Show.S03E01.2160p.HDR10.mkv' } };
  // "SDR" is almost never written into a release name: no tag means SDR.
  assert.deepEqual(applyStreamFilters([sdr, hdr], { hdr: ['SDR', 'HDR10'] }), [sdr, hdr]);
  // Asking for HDR only is a real choice and still hides the SDR copy.
  assert.deepEqual(applyStreamFilters([sdr, hdr], { hdr: ['HDR10'] }), [hdr]);
  assert.deepEqual(applyStreamFilters([sdr, hdr], { hdr: ['SDR'] }), [sdr]);
});

test('include sets never drop a row whose value cannot be read', () => {
  // A release name without a codec or audio tag is not proof that it breaks the
  // person's choice: the 6.3 include gate dropped every one of them (issue #38).
  const bare = { name: 'Show S03E01-GROUP', behaviorHints: { filename: 'Show.S03E01-GROUP.mkv' } };
  assert.deepEqual(applyStreamFilters([bare], { codecs: ['HEVC'] }), [bare]);
  assert.deepEqual(applyStreamFilters([bare], { audio: ['Atmos'] }), [bare]);
  // A detected value is still enforced.
  const avc = { name: 'Show S03E01 1080p WEB-DL H 264-GROUP', behaviorHints: { filename: 'Show.S03E01.1080p.WEB-DL.H.264-GROUP.mkv' } };
  assert.deepEqual(applyStreamFilters([avc], { codecs: ['HEVC'] }), []);
  // Quality/source include sets keep rows with no recognisable source tag and
  // still drop the ones they name.
  const web = { name: 'Show S03E01 1080p WEB-GROUP', behaviorHints: { filename: 'Show.S03E01.1080p.WEB-GROUP.mkv' } };
  const cam = { name: 'Show S03E01 CAM-GROUP', behaviorHints: { filename: 'Show.S03E01.CAM-GROUP.mkv' } };
  assert.deepEqual(applyStreamFilters([web, cam], { includeQualities: ['WEB-DL'] }), [web]);
});

test('codec and audio tags survive scene separator variants', () => {
  const variants = [
    { name: 'H 264', behaviorHints: { filename: 'Show.S03E01.H 264-GROUP.mkv' } },
    { name: 'H.264', behaviorHints: { filename: 'Show.S03E01.H.264-GROUP.mkv' } },
    { name: 'x264', behaviorHints: { filename: 'Show.S03E01.x264-GROUP.mkv' } },
  ];
  for (const row of variants) {
    assert.deepEqual(applyStreamFilters([row], { codecs: ['AVC'] }), [row], row.name);
    assert.deepEqual(applyStreamFilters([row], { codecs: ['HEVC'] }), [], row.name);
  }
  const ddp = { name: 'Show S03E01 DDP5 1', behaviorHints: { filename: 'Show.S03E01.DDP5 1.mkv' } };
  const eac3 = { name: 'Show S03E01 EAC3', behaviorHints: { filename: 'Show.S03E01.EAC3.mkv' } };
  assert.deepEqual(applyStreamFilters([ddp], { audio: ['DD+ 5.1'] }), [ddp]);
  assert.deepEqual(applyStreamFilters([eac3], { audio: ['DD+ 5.1'] }), [eac3]);
  assert.deepEqual(applyStreamFilters([ddp], { audio: ['AAC'] }), []);
});

test('sizes written in an addon title line reach the min/max and sort filters', () => {
  // Torrentio/Comet leave behaviorHints.videoSize empty and print the size in
  // the title ("💾 18.45 GB"), so the size chips and the size sort had no data.
  const big = { name: 'Torrentio\n4k', title: 'Film.2024.2160p.HDR\n👤 10 💾 18.45 GB ⚙️ Torrentio', url: 'https://example.com/big' };
  const small = { name: 'Torrentio\n1080p', title: 'Film.2024.1080p.WEB\n👤 10 💾 1.2 GB ⚙️ Torrentio', url: 'https://example.com/small' };
  assert.deepEqual(applyStreamFilters([big, small], savedStreamFilters({ filterMinSize: 5 })), [big]);
  assert.deepEqual(applyStreamFilters([big, small], savedStreamFilters({ filterMaxSize: 5 })), [small]);
  assert.deepEqual(applyStreamSort([small, big], 'size'), [big, small]);
});

test('a modern filter save ignores the legacy streamFilters object whole', () => {
  // Issue #38: a legacy object (minQuality / exclusions / cached-only) survived
  // an "Everything" save because the modern fields only overwrite their own
  // keys, and kept dropping every external TV result.
  const stale = {
    streamFilters: { minQuality: '2160p', excludeQualities: ['WEB-DL'], cachedOnly: true, minSizeGB: 50 },
    filterResolutions: [], filterQualities: [], filterSources: [],
    filterCodecs: [], filterHdr: [], filterAudio: [], filterMinSize: 0, filterMaxSize: 0,
  };
  assert.deepEqual(savedStreamFilters(stale), { resolutions: [], includeQualities: [], includeSources: [], codecs: [], hdr: [], audio: [] });
  const row = { name: 'Show S03E01', title: 'Show.S03E01.1080p.WEB-DL.mkv', url: 'https://example.com/a.mkv' };
  assert.equal(applyStreamFilters([row], savedStreamFilters(stale)).length, 1);
  // Legacy-only configs (old self-contained tokens) still use the object.
  assert.equal(savedStreamFilters({ streamFilters: { minQuality: '1080p' } }).minQuality, '1080p');
});
