// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');

const { ADDON_LIST, buildJackettioConfigUrls } = require('../src/streams/streamAddons.ts');
const streamAddons = require('../src/streams/streamAddons.ts');

test('Jackettio creates one configured manifest per active compatible provider', () => {
  const urls = buildJackettioConfigUrls({
    torboxApiKey: 'test-torbox-key',
    rdApiKey: 'test-rd-key',
    pmApiKey: 'test-premiumize-key',
  });

  assert.equal(urls.length, 3);
  for (const url of urls) {
    assert.match(url, /^https:\/\/jackettio\.elfhosted\.com\/.+\/manifest\.json$/);
  }

  const configs = urls.map(url => {
    const token = url.slice('https://jackettio.elfhosted.com/'.length, -'/manifest.json'.length);
    return JSON.parse(Buffer.from(token, 'base64').toString('utf8'));
  });
  assert.deepEqual(configs.map(config => config.debridId).sort(), ['premiumize', 'realdebrid', 'torbox']);
  assert.ok(configs.every(config => config.useStremThru === true));
  assert.ok(configs.every(config => Array.isArray(config.indexers) && config.indexers.length > 0));
});

test('Torrentio and Comet receive a Debrid-Link key under their own service id', () => {
  const config = { dlApiKey: 'synthetic-dl-key' };
  const torrentio = streamAddons.ADDONS.torrentio.buildConfigUrl(config);
  assert.match(torrentio, /^https:\/\/torrentio\.strem\.fun\/debridlink=synthetic-dl-key\/manifest\.json$/);

  const comet = streamAddons.ADDONS.comet.buildConfigUrl(config);
  const token = comet.slice('https://comet.feels.legal/'.length, -'/manifest.json'.length);
  const parsed = JSON.parse(Buffer.from(token, 'base64').toString('utf8'));
  assert.deepEqual(parsed.debridServices, [{ service: 'debridlink', apiKey: 'synthetic-dl-key' }]);
});

test('Torrentio and Comet receive an Offcloud key under their own service id', () => {
  const config = { ocApiKey: 'synthetic-oc-key' };
  const torrentio = streamAddons.ADDONS.torrentio.buildConfigUrl(config);
  assert.match(torrentio, /^https:\/\/torrentio\.strem\.fun\/offcloud=synthetic-oc-key\/manifest\.json$/);

  const comet = streamAddons.ADDONS.comet.buildConfigUrl(config);
  const token = comet.slice('https://comet.feels.legal/'.length, -'/manifest.json'.length);
  const parsed = JSON.parse(Buffer.from(token, 'base64').toString('utf8'));
  assert.deepEqual(parsed.debridServices, [{ service: 'offcloud', apiKey: 'synthetic-oc-key' }]);
});

test('Comet and Meteor receive the excluded audio languages in their language config', () => {
  const config = { torboxApiKey: 'synthetic-tb-key', filterExcludeAudioLanguages: ['Russian', 'Spanish'] };
  const comet = streamAddons.ADDONS.comet.buildConfigUrl(config);
  const cometToken = comet.slice('https://comet.feels.legal/'.length, -'/manifest.json'.length);
  const cometParsed = JSON.parse(Buffer.from(cometToken, 'base64').toString('utf8'));
  assert.deepEqual(cometParsed.languages.exclude, ['Russian', 'Spanish']);

  const meteor = streamAddons.ADDONS.meteor.buildConfigUrl(config);
  const meteorToken = meteor.slice('https://meteorfortheweebs.midnightignite.me/'.length, -'/manifest.json'.length);
  const meteorParsed = JSON.parse(Buffer.from(meteorToken, 'base64url').toString('utf8'));
  assert.deepEqual(meteorParsed.languages.exclude, ['Russian', 'Spanish']);
});

test('Jackettio is offered as a curated external stream addon', () => {
  assert.ok(ADDON_LIST.some(addon => addon.id === 'jackettio' && addon.name === 'Jackettio'));
});

test('Per-setup external timeout only shortens the operator budget', () => {
  const { resolveExternalBudget, EXTERNAL_TIME_BUDGET_MS } = streamAddons;
  assert.equal(resolveExternalBudget(3000, 6000), 3000);
  assert.equal(resolveExternalBudget(10000, 6000), 6000);
  assert.equal(resolveExternalBudget(100, 6000), 2000);
  assert.equal(resolveExternalBudget(undefined, 9000), 9000);
  assert.equal(resolveExternalBudget('junk', undefined), undefined);
  assert.ok(EXTERNAL_TIME_BUDGET_MS >= 4000 && EXTERNAL_TIME_BUDGET_MS <= 15000);
});

test('TheRARBG keeps only the requested episode and the requested show (issue #37)', async () => {
  const axios = require('axios');
  const originalGet = axios.get;
  axios.get = async () => ({ data: { results: [
    { n: 'Doc Nelle Tue Mani S03E10 MULTi 1080p', h: 'a'.repeat(40), i: 'tt11876490' },
    { n: 'DOC S03E09 1080p WEB-DL', h: 'b'.repeat(40), i: 'tt40548584' },
    { n: 'DOC S03E10 1080p WEB-DL', h: 'c'.repeat(40), i: 'tt40548584' },
    { n: 'Doc (2025) 1080p WEB-DL', h: 'd'.repeat(40) },
    { n: 'Doc.S03E01-E09.WEBRip.x264', h: 'e'.repeat(40), i: 'tt40548584' },
  ] } });
  try {
    const streams = await streamAddons.startExternalStreams(
      ['therarbg'],
      { pmApiKey: 'synthetic-test-only' },
      'series',
      'tt40548584:3:10',
      3000,
      {
        knabenMetadata: Promise.resolve({ title: 'Doc', year: '2025' }),
        season: 3, episode: 10, token: 'qa-only', origin: 'https://qa.invalid',
      },
    ).promise;
    assert.equal(streams.length, 1);
    assert.match(streams[0].name, /S03E10/);
    assert.equal(streams[0]._infoHash, 'c'.repeat(40));
  } finally {
    axios.get = originalGet;
  }
});

test('KNABEN duplicate infohashes yield one stream per active debrid provider', async () => {
  const axios = require('axios');
  const cache = require('../src/runtime/cache.ts');
  const originalGet = axios.get;
  const originalMset = cache.mset;
  const hash = 'a'.repeat(40);
  axios.get = async () => ({ data: { hits: [
    { hash, title: 'Synthetic.movie.2000.1080p', seeders: 10, magnetUrl: `magnet:?xt=urn:btih:${hash}&dn=one` },
    { hash, title: 'Synthetic movie 2000 2160p', seeders: 20, magnetUrl: `magnet:?xt=urn:btih:${hash}&dn=two` },
  ] } });
  cache.mset = async () => true;
  try {
    const streams = await streamAddons.fetchExternalStreams(
      ['knaben'],
      { provider: 'torbox', torboxApiKey: 'synthetic-test-only' },
      'movie',
      'tt0133093',
      4000,
      { knabenMetadata: Promise.resolve({ title: 'Synthetic movie', year: '2000' }), token: 'qa-only', origin: 'https://qa.invalid' },
    );
    assert.equal(streams.length, 1);
    assert.equal(streams[0]._sourceAddonId, 'knaben');
    assert.equal(streams[0]._debridProviderId, 'torbox');
    assert.match(streams[0].url, new RegExp(`/knaben/play/torbox/${hash}\\.json`));
  } finally {
    axios.get = originalGet;
    cache.mset = originalMset;
  }
});

export interface StreamAddonsTestTestModule {};
