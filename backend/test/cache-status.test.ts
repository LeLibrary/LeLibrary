// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');

const cacheStatus = require('../src/providers/cache-status.ts');

test('cache status is applied per provider and hash', () => {
  const rows = [
    { name: 'A', _debridProviderId: 'premiumize', _infoHash: 'a'.repeat(40) },
    { name: 'B', _debridProviderId: 'premiumize', _infoHash: 'b'.repeat(40) },
    { name: 'A on RD', _debridProviderId: 'realdebrid', _infoHash: 'a'.repeat(40) },
    { name: 'No hash', _debridProviderId: 'premiumize' },
  ];
  const status = new Map([
    [`premiumize:${'a'.repeat(40)}`, true],
    [`premiumize:${'b'.repeat(40)}`, false],
    [`realdebrid:${'a'.repeat(40)}`, false],
  ]);
  cacheStatus.annotateCacheStatus(rows, status);
  assert.equal(rows[0].isCached, true);
  assert.equal(rows[1].isCached, false);
  assert.equal(rows[2].isCached, false);
  assert.equal('isCached' in rows[3], false);
});

test('only providers with a usable batch check are asked', () => {
  const providers = cacheStatus.cacheCheckProviders();
  assert.ok(providers.includes('torbox'));
  assert.ok(providers.includes('realdebrid'));
  assert.ok(providers.includes('premiumize'));
  // AllDebrid removed /magnet/instant; Debrid-Link and Offcloud have none.
  assert.equal(providers.includes('alldebrid'), false);
  assert.equal(providers.includes('debridlink'), false);
  assert.equal(providers.includes('offcloud'), false);
});

test('an empty pair list never calls a provider', async () => {
  const status = await cacheStatus.checkCacheStatus({ pmApiKey: 'synthetic' }, []);
  assert.equal(status.size, 0);
});

test('a stored status is read from the mget Map without calling the provider', async () => {
  const cache = require('../src/runtime/cache.ts');
  const { hashShort } = require('../src/runtime/cache-fingerprint.ts');
  const axios = require('axios');
  const apiKey = 'synthetic-pm-key';
  const hash = 'a'.repeat(40);
  const key = cache.makeKey('cachecheck', 'premiumize', hashShort(apiKey), hash);
  await cache.mset([{ key, value: true, ttl: 900 }]);

  const originalGet = axios.get;
  const originalPost = axios.post;
  let calls = 0;
  axios.get = async () => { calls += 1; return { status: 200, data: {} }; };
  axios.post = async () => { calls += 1; return { status: 200, data: { response: [] } }; };
  try {
    const status = await cacheStatus.checkCacheStatus({ pmApiKey: apiKey }, [{ provider: 'premiumize', hash }]);
    assert.equal(status.get(`premiumize:${hash}`), true);
    assert.equal(calls, 0, 'a fresh 15-minute answer must not burn provider quota');
  } finally {
    axios.get = originalGet;
    axios.post = originalPost;
  }
});

test('large external batches are chunked, and TorBox uses the POST batch endpoint', async () => {
  const cache = require('../src/runtime/cache.ts');
  const axios = require('axios');
  const originalMget = cache.mget;
  const originalMset = cache.mset;
  const originalPost = axios.post;
  const originalGet = axios.get;
  const calls = [];
  cache.mget = async () => new Map();
  cache.mset = async () => true;
  axios.post = async (url, data, options) => {
    calls.push({ url, data, options });
    if (String(url).includes('api.torbox.app')) {
      return { status: 200, data: { data: data.hashes.map((hash) => ({ hash, size: 1 })) } };
    }
    if (String(url).includes('premiumize.me')) {
      return { status: 200, data: { response: data.has('items[]') ? [true] : [] } };
    }
    throw new Error('unexpected POST');
  };
  try {
    const hashes = Array.from({ length: 120 }, (_, i) => i.toString(16).padStart(40, '0'));
    const status = await cacheStatus.checkCacheStatus(
      { torboxApiKey: 'synthetic-torbox-key' },
      hashes.map((hash) => ({ provider: 'torbox', hash })),
    );
    assert.equal(calls.length, 2, '120 hashes split into 100 + 20');
    assert.equal(calls[0].data.hashes.length, 100);
    assert.equal(calls[1].data.hashes.length, 20);
    assert.equal(calls[0].options.params.format, 'list');
    assert.equal(status.get(`torbox:${hashes[0]}`), true);
    assert.equal(status.get(`torbox:${hashes[119]}`), true);
  } finally {
    cache.mget = originalMget;
    cache.mset = originalMset;
    axios.post = originalPost;
    axios.get = originalGet;
  }
});
