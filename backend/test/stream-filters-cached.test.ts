// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');

const { applyStreamFilters, discoveryStreamKeyParts, savedStreamFilters } = require('../src/catalog/discovery.ts');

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
