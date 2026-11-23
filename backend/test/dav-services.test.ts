// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');
const { createFakeWebdav } = require('./helpers/fake-webdav.ts');

process.env.WEBDAV_ALLOW_PRIVATE = 'on';
const webdav = require('../src/providers/webdav.ts');
const altmount = require('../src/providers/altmount.ts');
const nzbdav = require('../src/providers/nzbdav.ts');
const stremthru = require('../src/providers/stremthru.ts');
const providers = require('../src/providers/index.ts');

const GB = 1500;

function memoryCache() {
  const m = new Map();
  return { get: async (k) => m.get(k), set: async (k, v) => { m.set(k, v); } };
}

// AltMount serves the finished releases under /webdav/complete; NZBDav under
// /content. Both then use the ordinary category/release layout.
const ALT_FILES = {
  '/webdav/complete/Movies/Heat (1995)/Heat.1995.1080p.mkv': GB,
  '/webdav/complete/Movies/Heat (1995)/Heat.1995.nfo': 20,
  '/webdav/complete/Shows/Breaking Bad/Season 1/Breaking.Bad.S01E01.mkv': GB,
};
const NZB_FILES = {
  '/content/movies/Heat (1995)/Heat.1995.1080p.mkv': GB,
};

const altConfig = (dav) => ({ altmountUrl: dav.url, altmountApiKey: 'sab-key', altmountUser: 'u', altmountPassword: 'p' });
const nzbConfig = (dav) => ({ nzbdavUrl: dav.url, nzbdavApiKey: 'sab-key', nzbdavUser: 'u', nzbdavPassword: 'p' });
const stremConfig = (dav) => ({ stremthruUrl: dav.url, stremthruAuth: 'u:p' });
const ST_FILES = {
  '/v0/webdav/newz/Heat (1995)/Heat.1995.1080p.mkv': GB,
};

test('AltMount reads its /webdav tree as a library', async () => {
  const dav = await createFakeWebdav({ files: ALT_FILES });
  try {
    const items = await altmount.listAltMountLibrary(altConfig(dav), { deps: { cache: memoryCache() } });
    assert.deepEqual(items.map((i) => i.name).sort(), ['Breaking Bad Season 1', 'Heat (1995)']);
    const heat = items.find((i) => i.name === 'Heat (1995)');
    assert.equal(heat.source, 'altmount');
    assert.match(heat.id, /^am:[0-9a-f]{24}$/);
    const file = heat.files.find((f) => f.name.endsWith('.mkv'));
    // Refs stay relative to the service's own folder, so the proxy can add it.
    // Refs stay relative to the share root, so the proxy rebuilds the full
    // path (here AltMount's extra /complete level).
    assert.equal(webdav.fileRefToPath(file.id), '/complete/Movies/Heat (1995)/Heat.1995.1080p.mkv');
  } finally { await dav.close(); }
});

test('an AltMount address with the content path already in it is not doubled', async () => {
  const dav = await createFakeWebdav({ files: ALT_FILES });
  try {
    const full = await altmount.listAltMountLibrary({ ...altConfig(dav), altmountUrl: `${dav.url}/webdav/complete` }, { deps: { cache: memoryCache() } });
    assert.equal(full.length, 2);
    // People copy the share address AltMount shows, .../webdav/, not the root.
    const share = await altmount.listAltMountLibrary({ ...altConfig(dav), altmountUrl: `${dav.url}/webdav/` }, { deps: { cache: memoryCache() } });
    assert.equal(share.length, 2);
  } finally { await dav.close(); }
});

test('NZBDav reads its /content tree as a library', async () => {
  const dav = await createFakeWebdav({ files: NZB_FILES });
  try {
    const items = await nzbdav.listNzbDavLibrary(nzbConfig(dav), { deps: { cache: memoryCache() } });
    assert.deepEqual(items.map((i) => i.name), ['Heat (1995)']);
    assert.equal(items[0].source, 'nzbdav');
    assert.match(items[0].id, /^nz:[0-9a-f]{24}$/);
  } finally { await dav.close(); }
});

test('StremThru Newz reads its /v0/webdav/newz tree as a library', async () => {
  const dav = await createFakeWebdav({ files: ST_FILES });
  try {
    const items = await stremthru.listStremThruLibrary(stremConfig(dav), { deps: { cache: memoryCache() } });
    assert.deepEqual(items.map((i) => i.name), ['Heat (1995)']);
    assert.equal(items[0].source, 'stremthru');
    assert.match(items[0].id, /^st:[0-9a-f]{24}$/);
  } finally { await dav.close(); }
});

test('StremThru accepts its auth token base64-encoded', async () => {
  const dav = await createFakeWebdav({ files: ST_FILES });
  try {
    const auth = Buffer.from('u:p').toString('base64');
    const items = await stremthru.listStremThruLibrary({ ...stremConfig(dav), stremthruAuth: auth }, { deps: { cache: memoryCache() } });
    assert.deepEqual(items.map((i) => i.name), ['Heat (1995)']);
  } finally { await dav.close(); }
});

test('the SABnzbd API key is optional for the library', async () => {
  // The share login is what reads the library; the API key is for the tool's
  // own stream search. A WebDAV-only setup is valid.
  assert.equal(altmount.enabled({ altmountUrl: 'http://x:1', altmountUser: 'u', altmountPassword: 'p' }), true);
  assert.equal(altmount.enabled({ altmountUrl: 'http://x:1' }), false);
});

test('connection checks count what the scan will read', async () => {
  const dav = await createFakeWebdav({ files: ALT_FILES });
  try {
    const result = await altmount.verifyAltMount({ url: dav.url, apiKey: 'sab-key', user: 'u', password: 'p' }, { cache: memoryCache() });
    assert.equal(result.valid, true);
    assert.equal(result.folders, 2);
    assert.equal(result.videos, 0);
  } finally { await dav.close(); }
});

test('a wrong password is reported as auth, not an empty library', async () => {
  const dav = await createFakeWebdav({ files: ALT_FILES });
  try {
    const result = await altmount.verifyAltMount({ url: dav.url, apiKey: 'sab-key', user: 'u', password: 'wrong' }, { cache: memoryCache() });
    assert.equal(result.valid, false);
    assert.equal(result.error, 'auth');
    // The reply carries a code only: no address, user or password.
    const raw = JSON.stringify(result);
    assert.ok(!raw.includes(dav.url) && !raw.includes('wrong'));
  } finally { await dav.close(); }
});

test('a failed DAV scan leaks no address or login in its error', async () => {
  const url = 'http://127.0.0.1:1/';
  await assert.rejects(
    altmount.listAltMountLibrary({ altmountUrl: url, altmountUser: 'owner', altmountPassword: 'secret-pass' }, { deps: { cache: memoryCache() } }),
    (err) => {
      assert.equal(err.code, 'unreachable');
      assert.equal(err.message, 'webdav unreachable');
      return true;
    },
  );
});

test('the change probe notices a new release folder without crawling', async () => {
  const dav = await createFakeWebdav({ files: ALT_FILES });
  try {
    const cache = memoryCache();
    const first = await altmount.probeAltMount(altConfig(dav), { cache, now: () => 1_000 });
    dav.add('/webdav/complete/Movies/Dune Part Two/Dune.Part.Two.mkv', GB);
    // The shallow listing is reused for 15s, so the next probe is the one
    // after that window (the engine probes every 30s).
    const second = await altmount.probeAltMount(altConfig(dav), { cache, now: () => 20_000 });
    assert.ok(first && first.sig);
    assert.ok(second && second.sig);
    assert.notEqual(first.sig, second.sig);
  } finally { await dav.close(); }
});

test('playback proxies the requested byte range from the right folder', async () => {
  const dav = await createFakeWebdav({ files: ALT_FILES });
  try {
    const items = await altmount.listAltMountLibrary(altConfig(dav), { deps: { cache: memoryCache() } });
    const heat = items.find((i) => i.name === 'Heat (1995)');
    const file = heat.files.find((f) => f.name.endsWith('.mkv'));
    const headers = {};
    let status = 0;
    const res = {
      headersSent: false,
      set() { return res; }, status(value) { status = value; return res; },
      type() { return res; }, send() { return res; }, setHeader(name, value) { headers[name.toLowerCase()] = value; },
      end() { return res; }, destroy() {},
      writableEnded: false, on() { return res; },
    };
    const req = { method: 'GET', headers: { range: 'bytes=0-99' } };
    // The fake response is not a real writable stream, so the body copy stops
    // early; the request that matters was already made and headers were set.
    await altmount.proxyAltMountFile(req, res, altConfig(dav), file.id).catch(() => {});
    assert.equal(status, 206);
    assert.equal(headers['content-range'], `bytes 0-99/${GB}`);
    // The request went to the full path under /webdav/complete.
    const get = dav.log.find((entry) => entry.method === 'GET');
    assert.match(get.url, /^\/webdav\/complete\/Movies\/Heat%20\(1995\)\/Heat\.1995\.1080p\.mkv$/);
  } finally { await dav.close(); }
});

test('AltMount copies use the DAV playback bridge everywhere', () => {
  const builder = require('../src/catalog/builder.ts');
  const item = { source: 'altmount', id: 'am:abc', name: 'Heat (1995)', files: [{ id: 'ref', name: 'Heat.mkv', size: 10 }] };
  assert.equal(builder.wholeItemFileId(item), 'ref');
  assert.equal(builder.embeddedItemFiles(item).length, 1);
  const hints = builder.ownedStreamHints('Heat.mkv', 10, 'altmount', '');
  assert.equal(hints.notWebReady, true);
  assert.equal(hints.videoSize, 10);
  assert.match(builder.playRef('altmount', 'am:abc', 'ref', 'Heat.mkv'), /^lelibrary-play:\/\/altmount\//);
});

test('AltMount and NZBDav are active only with an address and both login fields', () => {
  assert.equal(providers.activeProviders({ provider: 'altmount', altmountUrl: 'http://x:1', altmountUser: 'u', altmountPassword: 'p' }).includes('altmount'), true);
  assert.equal(providers.activeProviders({ provider: 'altmount', altmountUrl: 'http://x:1', altmountApiKey: 'k', altmountUser: 'u', altmountPassword: 'p' }).includes('altmount'), true);
  assert.equal(providers.activeProviders({ provider: 'nzbdav', nzbdavUrl: 'http://x:1', nzbdavApiKey: 'k', nzbdavUser: 'u', nzbdavPassword: 'p' }).includes('nzbdav'), true);
  assert.equal(providers.providerBySource('altmount'), 'altmount');
  assert.equal(providers.providerBySource('nzbdav'), 'nzbdav');
  assert.equal(providers.providerByCat('am'), 'altmount');
  assert.equal(providers.providerByCat('nzbdav'), 'nzbdav');
  assert.equal(providers.providerByCat('st'), 'stremthru');
  assert.equal(providers.providerBySource('stremthru'), 'stremthru');
  assert.equal(providers.activeProviders({ provider: 'stremthru', stremthruUrl: 'http://x:1', stremthruAuth: 'u:p' }).includes('stremthru'), true);
});
