// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');

const { activeProviders, getUserKey } = require('../src/providers/index.ts');

// v5.5 setups keep provider keys in a sealed store and may not carry the
// legacy `provider` selection: activeProviders must infer it from key
// presence so a saved key stays usable. Legacy tokens always carry
// `provider`, so they never touch the inference branch.
test('infers providers from key presence when the provider field is absent', () => {
  assert.deepEqual(activeProviders({ torboxApiKey: 'tb-key' }), ['torbox']);
  assert.deepEqual(
    activeProviders({ rdApiKey: 'rd-key', adApiKey: 'ad-key' }),
    ['realdebrid', 'alldebrid'],
  );
  assert.deepEqual(activeProviders({ dlApiKey: 'dl-key' }), ['debridlink']);
  assert.deepEqual(activeProviders({ ocApiKey: 'oc-key' }), ['offcloud']);
  assert.deepEqual(activeProviders({ tmdbApiKey: 'tmdb-key' }), []);
  assert.deepEqual(activeProviders({}), []);
});

test('legacy provider selection still gates on keys', () => {
  assert.deepEqual(activeProviders({ provider: 'torbox', torboxApiKey: 'tb-key' }), ['torbox']);
  assert.deepEqual(activeProviders({ provider: 'torbox' }), []);
  assert.deepEqual(activeProviders({ provider: 'both', torboxApiKey: 'tb-key' }), ['torbox']);
  assert.deepEqual(
    activeProviders({ provider: 'torbox,realdebrid', torboxApiKey: 'tb-key', rdApiKey: 'rd-key' }),
    ['torbox', 'realdebrid'],
  );
});

test('inferred providers produce a stable user key', () => {
  const key = getUserKey({ torboxApiKey: 'tb-key' });
  assert.match(key, /^[0-9a-f]{12}$/);
  assert.equal(getUserKey({}), '');
});

test('WebDAV counts when its address and login are present, with no switch', () => {
  const config = { tmdbApiKey: 't', webdavUrl: 'https://dav.example.test/x', webdavUser: 'u', webdavPassword: 'p' };
  assert.deepEqual(activeProviders(config), ['webdav']);
  assert.deepEqual(activeProviders({ ...config, provider: 'webdav' }), ['webdav']);
  assert.deepEqual(activeProviders({ ...config, torboxApiKey: 'tb' }), ['torbox', 'webdav']);
  assert.deepEqual(activeProviders({ ...config, webdavUrl: 'not a url' }), []);
});

test('the WebDAV library keeps its id when only the password changes', () => {
  const base = { webdavUrl: 'https://dav.example.test/x', webdavUser: 'u', webdavPassword: 'p' };
  const id = getUserKey(base);
  assert.match(id, /^[0-9a-f]{12}$/);
  assert.equal(getUserKey({ ...base, webdavPassword: 'other' }), id);
  assert.notEqual(getUserKey({ ...base, webdavUser: 'v' }), id);
  assert.notEqual(getUserKey({ ...base, webdavUrl: 'https://dav.example.test/y' }), id);
  assert.equal(require('../src/providers/index.ts').providerBySource('webdav'), 'webdav');
  assert.equal(require('../src/providers/index.ts').providerByCat('dav'), 'webdav');
});

test('Debrid-Link is a torrent provider with its own source and catalogue prefix', () => {
  const providers = require('../src/providers/index.ts');
  assert.equal(providers.providerBySource('debridlink'), 'debridlink');
  assert.equal(providers.providerByCat('dl'), 'debridlink');
  assert.equal(providers.PROVIDER_META.debridlink.key, 'dlApiKey');
  assert.deepEqual(providers.activeProviders({ provider: 'debridlink,weird', dlApiKey: 'k' }), ['debridlink']);
});

test('Offcloud is a torrent and hoster provider with its own prefix', () => {
  const providers = require('../src/providers/index.ts');
  assert.equal(providers.providerBySource('offcloud'), 'offcloud');
  assert.equal(providers.providerByCat('oc'), 'offcloud');
  assert.equal(providers.PROVIDER_META.offcloud.key, 'ocApiKey');
  assert.deepEqual(providers.activeProviders({ provider: 'offcloud,weird', ocApiKey: 'k' }), ['offcloud']);
});
