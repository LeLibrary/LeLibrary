// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');

const { parseStreamCacheInfo, annotateStreamCacheInfo } = require('../src/streams/cache-info.ts');
const { reformatExternalStream } = require('../src/catalog/builder.ts');
const { applyStreamFilters, buildDiscoveryStreams } = require('../src/catalog/discovery.ts');

const FILE = 'Film.2024.1080p.WEB-DL.DDP5.1.H.264-GROUP.mkv';
const hint = (extra = {}) => ({ filename: FILE, videoSize: 2_000_000_000, ...extra });

test('cache-info reads provider tags from Torrentio, Comet, MediaFusion and structured AIOStreams fields', () => {
  assert.deepEqual(parseStreamCacheInfo({ name: '[TB+] Torrentio\n1080p' }), { providerId: 'torbox', cached: true });
  assert.deepEqual(parseStreamCacheInfo({ name: '[TB download] Torrentio\n1080p' }), { providerId: 'torbox', cached: false });
  assert.deepEqual(parseStreamCacheInfo({ name: '[RD+] Torrentio\n4K' }), { providerId: 'realdebrid', cached: true });
  assert.deepEqual(parseStreamCacheInfo({ name: '[RD download] Torrentio\n4K' }), { providerId: 'realdebrid', cached: false });
  assert.deepEqual(parseStreamCacheInfo({ name: '[TB⚡] Comet 1080p' }), { providerId: 'torbox', cached: true });
  assert.deepEqual(parseStreamCacheInfo({ name: '[TB⬇️] Comet 1080p' }), { providerId: 'torbox', cached: false });
  assert.deepEqual(parseStreamCacheInfo({ name: 'MediaFusion [TB ⚡️] 1080p' }), { providerId: 'torbox', cached: true });
  assert.deepEqual(parseStreamCacheInfo({ name: 'MediaFusion [TB ⏳] 1080p' }), { providerId: 'torbox', cached: false });
  assert.deepEqual(parseStreamCacheInfo({
    name: 'Movie 2024 1080p', behaviorHints: { service: 'realdebrid', cached: false },
  }), { providerId: 'realdebrid', cached: false });
  assert.deepEqual(parseStreamCacheInfo({
    name: '[TB+] Movie', behaviorHints: { service: 'realdebrid', cached: false },
  }), { providerId: 'realdebrid', cached: false }, 'structured cache state wins over a name marker');
  assert.deepEqual(parseStreamCacheInfo({ name: 'AIOStreams (Instant TB) 1080p' }), { providerId: 'torbox', cached: true });
  assert.deepEqual(parseStreamCacheInfo({ name: 'AIOStreams (TB) 1080p' }), { providerId: 'torbox', cached: false });
});

test('unknown and P2P rows are not treated as cached, and release names never match provider codes', () => {
  assert.deepEqual(parseStreamCacheInfo({ name: 'Torrentio\n4k' }), { providerId: null, cached: null });
  assert.deepEqual(parseStreamCacheInfo({ name: 'Movie.2024.1080p [TORBOX]', _debridProviderId: 'torbox' }), { providerId: 'torbox', cached: null });
  assert.deepEqual(parseStreamCacheInfo({ name: '[TORRENT🧲] Comet 2160p' }), { providerId: null, cached: null });
  assert.deepEqual(parseStreamCacheInfo({ name: '[P2P] Meteor\n2160p' }), { providerId: null, cached: null });
  // "WEB-DL" contains "DL"; an ordinary release filename is not a Debrid-Link tag.
  for (const name of [
    'Show.S03E01.1080p.AMZN.WEB-DL.DDP5.1.H.264-GROUP',
    'Film.2024.1080p.WEB-DL.mkv',
    'Movie [WD-13] 1080p',
  ]) assert.deepEqual(parseStreamCacheInfo({ name }), { providerId: null, cached: null }, name);
});

test('uncached Torrentio/Comet/AIOStreams rows are formatted as uncached, not [TB+]', () => {
  const torrentioUncached = {
    _sourceAddon: 'Torrentio', name: '[TB download] Torrentio\n1080p', description: 'Film 2024', behaviorHints: hint(),
  };
  const torrentioCached = {
    _sourceAddon: 'Torrentio', name: '[TB+] Torrentio\n1080p', description: 'Film 2024', behaviorHints: hint(),
  };
  const cometUncached = {
    _sourceAddon: 'Comet', name: '[TB⬇️] Comet 1080p', description: 'Film 2024', behaviorHints: hint(),
  };
  const cometCached = {
    _sourceAddon: 'Comet', name: '[TB⚡] Comet 1080p', description: 'Film 2024', behaviorHints: hint(),
  };
  const aioUncached = {
    _sourceAddon: 'AIOStreams', name: 'Movie 2024 1080p', description: 'Film 2024',
    behaviorHints: hint({ service: 'realdebrid', cached: false }),
  };
  const aioCached = {
    _sourceAddon: 'AIOStreams', name: 'Movie 2024 1080p', description: 'Film 2024',
    behaviorHints: hint({ service: 'realdebrid', cached: true }),
  };

  const uncached = reformatExternalStream(torrentioUncached, null, {});
  assert.match(uncached.name, /^\[TB download\] Torrentio/);
  assert.match(uncached.description, /^⏳ Torrentio/);
  assert.equal(uncached.isCached, false);

  const cached = reformatExternalStream(torrentioCached, null, {});
  assert.match(cached.name, /^\[TB\+\] Torrentio/);
  assert.match(cached.description, /^⚡ Torrentio/);
  assert.equal(cached.isCached, true);

  const cometOff = reformatExternalStream(cometUncached, null, {});
  assert.match(cometOff.name, /^\[TB download\] Comet/);
  assert.match(cometOff.description, /^⏳ Comet/);

  const cometOn = reformatExternalStream(cometCached, null, {});
  assert.match(cometOn.name, /^\[TB\+\] Comet/);
  assert.match(cometOn.description, /^⚡ Comet/);

  const aioOff = reformatExternalStream(aioUncached, null, {});
  assert.match(aioOff.name, /^\[RD download\] AIOStreams/);
  assert.match(aioOff.description, /^⏳ AIOStreams/);
  assert.equal(aioOff.isCached, false);

  const aioOn = reformatExternalStream(aioCached, null, {});
  assert.match(aioOn.name, /^\[RD\+\] AIOStreams/);
  assert.match(aioOn.description, /^⚡ AIOStreams/);

  const p2p = reformatExternalStream({
    _sourceAddon: 'Torrentio', name: 'Torrentio\n1080p', description: 'Film', behaviorHints: hint(),
  }, null, {});
  assert.doesNotMatch(p2p.name, /TB\+|download/);
  assert.doesNotMatch(p2p.description, /⚡|⏳/);
});

test('cached-only filters use structured and name-line cache state, and keep unknown rows only when loose', () => {
  const raw = [
    { name: '[TB+] Torrentio\n1080p', behaviorHints: hint() },
    { name: '[TB download] Torrentio\n1080p', behaviorHints: hint() },
    { name: '[TB⬇️] Comet 1080p', behaviorHints: hint() },
    { name: 'Movie 2024 1080p', behaviorHints: hint({ service: 'realdebrid', cached: false }) },
    { name: 'Torrentio\n1080p', behaviorHints: hint() },
  ];
  assert.equal(applyStreamFilters(raw, { cachedOnly: true }).length, 2, 'cached plus unknown P2P');
  assert.equal(applyStreamFilters(raw, { cachedOnly: true, cachedOnlyStrict: true }).length, 1, 'only cached');
});

test('discovery pipeline formats every external row with its own real cache state', async () => {
  const external = [
    { name: '[TB download] Torrentio\n1080p', url: 'https://example.test/a.mkv', title: 'A', infoHash: 'a'.repeat(40), behaviorHints: hint({ filename: 'A.2024.1080p.mkv', videoSize: 1_000_000_000 }) },
    { name: '[TB+] Torrentio\n720p', url: 'https://example.test/b.mkv', title: 'B', infoHash: 'b'.repeat(40), behaviorHints: hint({ filename: 'B.2024.720p.mkv', videoSize: 2_000_000_000 }) },
    { name: '[TB⬇️] Comet 1080p', url: 'https://example.test/c.mkv', title: 'C', infoHash: 'c'.repeat(40), behaviorHints: hint({ filename: 'C.2024.1080p.mkv', videoSize: 3_000_000_000 }) },
    { name: 'D 2024', url: 'https://example.test/d.mkv', title: 'D', infoHash: 'd'.repeat(40), behaviorHints: hint({ filename: 'D.2024.1080p.mkv', videoSize: 4_000_000_000, service: 'realdebrid', cached: false }) },
  ].map((row) => ({ ...row, _sourceAddon: row.name.includes('Comet') ? 'Comet' : 'Torrentio' }));
  const result = await buildDiscoveryStreams({
    config: { streamAddons: ['torrentio', 'comet'], streamNotices: 'off' },
    tmdbApiKey: 'synthetic', type: 'movie', id: 'tt0133093', lang: 'en-US', customStreams: [],
    userKey: null, externalAddons: ['torrentio', 'comet'], requestPolicy: {},
    runtime: {
      imdbToTmdbCached: async () => ({ tmdbId: 603 }),
      fetchExternalStreams: async () => external.map((row) => ({ ...row })),
      applyStreamNotices: async (streams) => streams,
    },
  });
  const byUrl = Object.fromEntries(result.streams.filter((s) => s.url).map((s) => [s.url, s]));
  assert.match(byUrl['https://example.test/a.mkv'].name, /^\[TB download\] Torrentio/);
  assert.match(byUrl['https://example.test/a.mkv'].description, /^⏳ Torrentio/);
  assert.match(byUrl['https://example.test/b.mkv'].name, /^\[TB\+\] Torrentio/);
  assert.match(byUrl['https://example.test/b.mkv'].description, /^⚡ Torrentio/);
  assert.match(byUrl['https://example.test/c.mkv'].name, /^\[TB download\] Comet/);
  assert.match(byUrl['https://example.test/d.mkv'].name, /^\[RD download\] Torrentio/);
  assert.equal(result.streams.some((s) => /^\[TB\+\] Comet/.test(s.name)), false);
});

test('annotateStreamCacheInfo fills cache/provider without touching explicit owned state', () => {
  const rows = annotateStreamCacheInfo([
    { name: '[RD+] Torrentio\n4K' },
    { name: '[RD download] Torrentio\n1080p' },
    { isCached: true, _debridProviderId: 'easynewspp', name: 'Easynews++' },
    { _owned: true, name: '[TB⚡] LeLibrary' },
  ]);
  assert.deepEqual(rows.map((row) => [row._debridProviderId, row.isCached]), [
    ['realdebrid', true],
    ['realdebrid', false],
    ['easynewspp', true],
    [undefined, true],
  ]);
});


test('community addon rows are verified against provider cache status, overriding false markers', async () => {
  const axios = require('axios');
  const cacheStatus = require('../src/providers/cache-status.ts');
  const originalGet = axios.get;
  const originalCheck = cacheStatus.checkCacheStatus;
  axios.get = async (url) => ({ data: { streams: String(url).includes('torrentio')
    ? [
        { name: '[TB+] Torrentio\n1080p', title: 'Film 1080p', infoHash: 'a'.repeat(40), behaviorHints: hint() },
        { name: '[TB download] Torrentio\n720p', title: 'Film 720p', infoHash: 'b'.repeat(40), behaviorHints: hint({ filename: 'Film.2024.720p.mkv', videoSize: 1_000_000_000 }) },
      ]
    : [
        { name: '[TB⚡] Comet 1080p', description: 'Film 1080p', infoHash: 'c'.repeat(40), behaviorHints: hint({ videoSize: 3_000_000_000 }) },
        { name: '[TB⬇️] Comet 720p', description: 'Film 720p', infoHash: 'd'.repeat(40), behaviorHints: hint({ filename: 'Film.2024.720p.mkv', videoSize: 4_000_000_000 }) },
      ] } });
  let seen = 0;
  cacheStatus.checkCacheStatus = async (_config, pairs) => {
    seen += pairs.length;
    // Provider disagrees with every addon marker: a and c are not cached;
    // b and d are cached.
    return new Map([
      [`torbox:${'a'.repeat(40)}`, false],
      [`torbox:${'b'.repeat(40)}`, true],
      [`torbox:${'c'.repeat(40)}`, false],
      [`torbox:${'d'.repeat(40)}`, true],
    ]);
  };
  try {
    const { startExternalStreams } = require('../src/streams/streamAddons.ts');
    const rows = await startExternalStreams(
      ['torrentio', 'comet'],
      { provider: 'torbox', torboxApiKey: 'synthetic-key' },
      'movie', 'tt0133093', 3000,
      { token: 'qa', origin: 'https://qa.invalid' },
    ).promise;
    assert.equal(seen, 4, 'every external row with a provider and hash is checked');
    assert.deepEqual(rows.map((row) => [row._debridProviderId, row.isCached]), [
      ['torbox', false], ['torbox', true], ['torbox', false], ['torbox', true],
    ]);
  } finally {
    axios.get = originalGet;
    cacheStatus.checkCacheStatus = originalCheck;
  }
});

test('failed verification removes unverified cached markers instead of trusting the addon', async () => {
  const cacheStatus = require('../src/providers/cache-status.ts');
  const originalCheck = cacheStatus.checkCacheStatus;
  cacheStatus.checkCacheStatus = async () => { throw new Error('provider unavailable'); };
  try {
    const { markRowCacheStatus } = require('../src/streams/streamAddons.ts');
    const rows = await markRowCacheStatus('torrentio', [{
      name: '[TB+] Torrentio\n1080p', _debridProviderId: 'torbox', _infoHash: 'e'.repeat(40), isCached: true,
      behaviorHints: hint(),
    }], { provider: 'torbox', torboxApiKey: 'synthetic-key' });
    assert.equal(rows[0].isCached, null);
    assert.equal(parseStreamCacheInfo(rows[0]).cached, null, 'explicit null overrides the name marker');
    const formatted = reformatExternalStream(rows[0], null, {});
    assert.doesNotMatch(formatted.name, /TB\+/);
    assert.doesNotMatch(formatted.description, /⚡/);
  } finally {
    cacheStatus.checkCacheStatus = originalCheck;
  }
});
