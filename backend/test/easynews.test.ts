// @ts-nocheck
// Easynews+ / Easynews++: URL building, the no-provider gate and row marking.
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  EASYNEWS_PLUS_HOST, EASYNEWS_PLUS_PLUS_HOST,
  easynewsPlusUrl, easynewsPlusPlusUrl, hasEasynewsSource, easynewsPlusConfig,
} = require('../src/streams/easynews.ts');
const { fetchExternalStreams } = require('../src/streams/streamAddons.ts');
const { hasMetadata } = require('../src/catalog/metadata-gate.ts');

const creds = { easynewsUser: 'synthetic-user', easynewsPass: 'synthetic-pass' };

function decodeConfig(url) {
  const segment = new URL(url).pathname.split('/').filter(Boolean)[0];
  return JSON.parse(decodeURIComponent(segment));
}

test('Easynews+ gets its config in the URL, with the documented sorts', () => {
  const url = easynewsPlusUrl(creds);
  assert.ok(url.startsWith(`${EASYNEWS_PLUS_HOST}/`));
  assert.ok(url.endsWith('/manifest.json'));
  const config = decodeConfig(url);
  assert.equal(config.username, 'synthetic-user');
  assert.equal(config.password, 'synthetic-pass');
  assert.equal(config.sort1, 'Size');
  assert.equal(config.sort3, 'Date & Time');
});

test('Easynews++ gets strict title matching and its own origin', () => {
  const url = easynewsPlusPlusUrl(creds);
  assert.ok(url.startsWith(`${EASYNEWS_PLUS_PLUS_HOST}/`));
  const config = decodeConfig(url);
  assert.equal(config.username, 'synthetic-user');
  assert.equal(config.password, 'synthetic-pass');
  assert.equal(config.strictTitleMatching, 'on');
  assert.equal(config.baseUrl, EASYNEWS_PLUS_PLUS_HOST);
  assert.equal(config.sortingPreference, 'quality_first');
});

test('no login means no URL and no Easynews source', () => {
  assert.equal(easynewsPlusUrl({}), null);
  assert.equal(easynewsPlusPlusUrl({ easynewsUser: 'only-user' }), null);
  assert.equal(hasEasynewsSource({ ...creds }), false, 'credential alone is not an enabled source');
  assert.equal(hasEasynewsSource({ ...creds, streamAddons: ['easynewspp'] }), true);
  assert.equal(hasEasynewsSource({ streamAddons: ['easynewspp'] }), false, 'no login');
  assert.equal(hasEasynewsSource({ ...creds, streamAddons: ['torrentio'] }), false);
});

test('an Easynews-only setup gets TMDB metadata without a debrid provider', () => {
  const config = { tmdbApiKey: 'synthetic-tmdb', streamAddons: ['easynewspp'], ...creds };
  assert.equal(hasMetadata({ config, activeProviders: 0 }), true);
  // A source toggled on without a saved login cannot play anything, so it must
  // not open catalogue rows (2026-12-02 review, 3.2).
  assert.equal(hasMetadata({ config: { tmdbApiKey: 'synthetic-tmdb', streamAddons: ['easynewspp'] }, activeProviders: 0 }), false);
  assert.equal(hasMetadata({ config: { tmdbApiKey: 'synthetic-tmdb', streamAddons: ['easynewsplus'], easynewsUser: 'user-only' }, activeProviders: 0 }), false);
  // No Easynews source and no provider: unchanged, no metadata.
  assert.equal(hasMetadata({ config: { tmdbApiKey: 'synthetic-tmdb', streamAddons: ['torrentio'] }, activeProviders: 0 }), false);
});

test('Easynews rows are playable and badged as Easynews, not as a debrid provider', async () => {
  const axios = require('axios');
  const originalGet = axios.get;
  const seen = [];
  axios.get = async (url) => {
    seen.push(url);
    return { data: { streams: [{ name: 'The.Matrix.1999.1080p', url: 'https://members.easynews.com/dl/matrix.mkv', behaviorHints: { filename: 'The.Matrix.1999.1080p.mkv' } }] } };
  };
  try {
    const rows = await fetchExternalStreams(
      ['easynewspp'], { ...creds }, 'movie', 'tt0133093', 5000,
    );
    assert.equal(rows.length, 1);
    assert.equal(seen.length, 1);
    assert.ok(seen[0].includes(encodeURIComponent('"strictTitleMatching":"on"')));
    assert.equal(rows[0]._debridProviderId, 'easynewspp');
    assert.equal(rows[0].isCached, true);
    assert.equal(rows[0]._sourceAddonId, 'easynewspp');
  } finally {
    axios.get = originalGet;
  }
});

test('an upstream login-error row is not offered as a playable instant stream', async () => {
  const axios = require('axios');
  const originalGet = axios.get;
  axios.get = async () => ({
    data: { streams: [
      { name: 'Easynews error', url: 'https://example.com/error', notWebReady: true },
      { name: 'The.Matrix.1999.1080p', url: 'https://members.easynews.com/dl/matrix.mkv' },
    ] },
  });
  try {
    const rows = await fetchExternalStreams(['easynewspp'], creds, 'movie', 'tt0133093', 5000);
    assert.equal(rows.some((row: any) => String(row.url || '').includes('example.com/error')), false);
    assert.equal(rows.some((row: any) => String(row.url || '').includes('members.easynews.com')), true);
  } finally {
    axios.get = originalGet;
  }
});

test('a login error with no real results becomes a notice, not a playable row', async () => {
  const axios = require('axios');
  const originalGet = axios.get;
  axios.get = async () => ({ data: { streams: [{ name: 'Easynews error', url: 'https://example.com/error', notWebReady: true }] } });
  try {
    const rows = await fetchExternalStreams(['easynewspp'], creds, 'movie', 'tt0133093', 5000);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]._notice, true);
    assert.equal(rows[0]._transientNotice, true);
    assert.equal(rows[0].isCached, undefined);
  } finally {
    axios.get = originalGet;
  }
});

test('without the login nothing is requested', async () => {
  const axios = require('axios');
  const originalGet = axios.get;
  let calls = 0;
  axios.get = async () => { calls += 1; return { data: { streams: [] } }; };
  try {
    const rows = await fetchExternalStreams(['easynewsplus'], { }, 'movie', 'tt0133093', 5000);
    assert.deepEqual(rows, []);
    assert.equal(calls, 0);
  } finally {
    axios.get = originalGet;
  }
});

test('the Easynews+ config carries only the login and the sorts', () => {
  const config = easynewsPlusConfig(creds);
  assert.deepEqual(Object.keys(config).sort(), ['password', 'sort1', 'sort1Direction', 'sort2', 'sort2Direction', 'sort3', 'sort3Direction', 'username']);
});
