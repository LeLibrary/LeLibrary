// @ts-nocheck
// Debrid-Link adapter: the seedbox and the Downloader are the library.
// Synthetic payloads only.
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getDebridLinkDownloads,
  getDebridLinkFiles,
  getDebridLinkStreamLink,
  debridLinkProbe,
  verifyDebridLinkKey,
} = require('../src/providers/debridlink.ts');

const torrent = (overrides = {}) => ({
  id: '2115ca3cf4356d24510',
  name: 'The.Movie.2024.1080p',
  created: 1795718295,
  hashString: '89bd1572ff0b5697a256e0e14fc62e3032756ff8',
  status: 8,
  totalSize: 2556175746,
  downloadPercent: 100,
  files: [
    { id: '2115ca3cf4356d24510-1', name: 'The.Movie.2024.1080p.mkv', size: 2000000000, downloadUrl: 'https://seed20.debrid.link/dl/one', downloadPercent: 100 },
  ],
  ...overrides,
});

const link = (overrides = {}) => ({
  id: 'ab034778198a045c1ed80be271cdd029b76874f6fc',
  name: 'Show.S01E01.1080p.WEB.mkv',
  url: 'https://hoster.example/file/one',
  downloadUrl: 'https://dl6.debrid.link/dl/web-one',
  created: 1794592292,
  size: 125002,
  expired: false,
  isProcessing: false,
  host: 'hoster.example',
  ...overrides,
});

// Path-aware fake: the adapter asks /seedbox/list and /downloader/list.
const router = ({ torrents = [], links = [], seedboxPages = { next: -1 }, webPages = { next: -1 } } = {}, calls = []) => (
  async (_key, method, path, options) => {
    calls.push({ method, path, options });
    if (path === '/seedbox/list') return { data: torrents, pagination: seedboxPages };
    if (path === '/downloader/list') return { data: links, pagination: webPages };
    if (path === '/downloader/add') return { data: link({ downloadUrl: 'https://dl6.debrid.link/dl/refreshed' }) };
    return { data: [] };
  }
);

test('seedbox torrents become library downloads, complete ones only', async () => {
  const calls = [];
  const request = router({
    torrents: [
      torrent(),
      torrent({ id: 'downloading', status: 4, downloadPercent: 42 }),
      torrent({ id: 'paused', status: 0 }),
      torrent({ id: 'finished', status: 100, name: 'Finished.Movie' }),
      { id: 'no-status', name: 'Unknown' },
    ],
  }, calls);
  const items = await getDebridLinkDownloads('synthetic-key', request);
  assert.equal(items.length, 2);
  const [first, second] = items;
  assert.equal(first.id, '2115ca3cf4356d24510');
  assert.equal(first.source, 'debridlink');
  assert.equal(first.size, 2556175746);
  assert.equal(first.hash, '89bd1572ff0b5697a256e0e14fc62e3032756ff8');
  assert.equal(first.created_at, '2026-11-26T18:38:15.000Z');
  assert.equal(first.download_finished, true);
  assert.equal(second.id, 'finished');
  assert.equal(calls[0].path, '/seedbox/list');
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[0].options.params.structureType, 'list');
});

test('Debrid-Link web downloads join the library with the web: id (issue #31)', async () => {
  const calls = [];
  const request = router({
    torrents: [torrent()],
    links: [
      link(),
      link({ id: 'third', name: 'Other.Show.S02E02.mkv', expired: true }),
      link({ id: 'processing', name: 'Still.Processing.mkv', isProcessing: true }),
      { id: '', name: 'No id' },
    ],
  }, calls);
  const items = await getDebridLinkDownloads('synthetic-key', request);
  assert.deepEqual(items.map((item) => item.id), [
    '2115ca3cf4356d24510',
    'web:ab034778198a045c1ed80be271cdd029b76874f6fc',
    'web:third',
  ]);
  const web = items[1];
  assert.equal(web.source, 'debridlink');
  assert.equal(web.name, 'Show.S01E01.1080p.WEB.mkv');
  assert.equal(web.filename, 'Show.S01E01.1080p.WEB.mkv');
  assert.equal(web.size, 125002);
  assert.equal(web.download_finished, true);
  assert.equal(web.created_at, '2026-11-13T17:51:32.000Z');
  assert.equal(calls.some((call) => call.path === '/downloader/list'), true);
  // A link still being processed cannot play, so it waits for a later scan.
  assert.equal(items.some((item) => item.id === 'web:processing'), false);
});

test('pagination follows next for torrents and web downloads', async () => {
  const pages = { seedbox: [], web: [] };
  const request = async (_key, _method, path, options) => {
    if (path === '/seedbox/list') {
      pages.seedbox.push(options.params.page);
      return options.params.page === 0
        ? { data: [torrent({ id: 'a' })], pagination: { next: 1 } }
        : { data: [torrent({ id: 'b' })], pagination: { next: -1 } };
    }
    pages.web.push(options.params.page);
    return options.params.page === 0
      ? { data: [link({ id: 'w1' })], pagination: { next: 1 } }
      : { data: [link({ id: 'w2' })], pagination: { next: -1 } };
  };
  const items = await getDebridLinkDownloads('synthetic-key', request);
  assert.deepEqual(pages.seedbox, [0, 1]);
  assert.deepEqual(pages.web, [0, 1]);
  assert.deepEqual(items.map((item) => item.id), ['a', 'b', 'web:w1', 'web:w2']);
});

test('a failing downloader keeps the torrents, a rejected key does not', async () => {
  const partial = async (_key, _method, path) => (path === '/seedbox/list'
    ? { data: [torrent()], pagination: { next: -1 } }
    : { error: 'maintenance', status: 503 });
  const items = await getDebridLinkDownloads('synthetic-key', partial);
  assert.deepEqual(items.map((item) => item.id), ['2115ca3cf4356d24510']);

  await assert.rejects(
    getDebridLinkDownloads('synthetic-key', async () => ({ error: 'badToken', status: 401 })),
    (err) => err.message === 'Debrid-Link authentication failed' && !err.message.includes('synthetic-key'),
  );
  await assert.rejects(
    getDebridLinkFiles('synthetic-key', 'x', async () => ({ error: 'badToken', status: 401 })),
    /authentication failed/,
  );
  await assert.rejects(
    getDebridLinkStreamLink('synthetic-key', 'x', 'y', async () => ({ error: 'badToken', status: 401 })),
    /authentication failed/,
  );
});

test('only complete files with a download URL are listed', async () => {
  const request = async () => ({
    data: [torrent({
      files: [
        { id: 'f1', name: 'ready.mkv', size: 10, downloadUrl: 'https://seed/dl/1', downloadPercent: 100 },
        { id: 'f2', name: 'partial.mkv', size: 10, downloadUrl: 'https://seed/dl/2', downloadPercent: 60 },
        { id: 'f3', name: 'nolink.mkv', size: 10, downloadPercent: 100 },
      ],
    })],
  });
  const files = await getDebridLinkFiles('synthetic-key', '2115ca3cf4356d24510', request);
  assert.deepEqual(files, [{ id: 'f1', name: 'ready.mkv', size: 10 }]);
});

test('a web download is its own single file', async () => {
  const request = router({ links: [link()] });
  const files = await getDebridLinkFiles('synthetic-key', 'web:ab034778198a045c1ed80be271cdd029b76874f6fc', request);
  assert.deepEqual(files, [{ id: 'ab034778198a045c1ed80be271cdd029b76874f6fc', name: 'Show.S01E01.1080p.WEB.mkv', size: 125002 }]);
  const processing = router({ links: [link({ isProcessing: true })] });
  assert.deepEqual(await getDebridLinkFiles('synthetic-key', 'web:ab034778198a045c1ed80be271cdd029b76874f6fc', processing), []);
});

test('a stream link is the selected file CDN URL', async () => {
  const request = async () => ({
    data: [torrent({
      files: [
        { id: 'ep1', name: 'S01E01.mkv', downloadUrl: 'https://seed/dl/1', downloadPercent: 100 },
        { id: 'ep2', name: 'S01E02.mkv', downloadUrl: 'https://seed/dl/2', downloadPercent: 100 },
      ],
    })],
  });
  assert.equal(await getDebridLinkStreamLink('synthetic-key', 'id', 'ep2', request), 'https://seed/dl/2');
  // An unknown file id falls back to the first ready file rather than failing
  // the whole play.
  assert.equal(await getDebridLinkStreamLink('synthetic-key', 'id', 'gone', request), 'https://seed/dl/1');
});

test('a web download plays from its CDN link and refreshes an expired one', async () => {
  const fresh = router({ links: [link()] });
  assert.equal(
    await getDebridLinkStreamLink('synthetic-key', 'web:ab034778198a045c1ed80be271cdd029b76874f6fc', 'ignored', fresh),
    'https://dl6.debrid.link/dl/web-one',
  );

  const expiredCalls = [];
  const expired = router({ links: [link({ expired: true })] }, expiredCalls);
  assert.equal(
    await getDebridLinkStreamLink('synthetic-key', 'web:third', 'ignored', expired),
    'https://dl6.debrid.link/dl/refreshed',
  );
  const add = expiredCalls.find((call) => call.path === '/downloader/add');
  assert.equal(add.method, 'POST');
  assert.equal(add.options.form.url, 'https://hoster.example/file/one');

  // No hoster URL to re-add: the link is simply unavailable.
  const broken = router({ links: [link({ expired: true, url: '' })] });
  assert.equal(await getDebridLinkStreamLink('synthetic-key', 'web:third', 'ignored', broken), null);
});

test('a renewed link is not re-added on every play', async () => {
  const calls = [];
  const request = router({ links: [link({ id: 'cache-me', expired: true })] }, calls);
  const first = await getDebridLinkStreamLink('synthetic-key-cache', 'web:cache-me', 'x', request);
  const second = await getDebridLinkStreamLink('synthetic-key-cache', 'web:cache-me', 'x', request);
  assert.equal(first, 'https://dl6.debrid.link/dl/refreshed');
  assert.equal(second, first);
  assert.equal(calls.filter((call) => call.path === '/downloader/add').length, 1);
});

test('a bare CDN host gets a scheme so the player accepts it', async () => {
  const request = router({ links: [link({ downloadUrl: 'dl6.debrid.link/dl/bare' })] });
  assert.equal(
    await getDebridLinkStreamLink('synthetic-key', 'web:ab034778198a045c1ed80be271cdd029b76874f6fc', 'x', request),
    'https://dl6.debrid.link/dl/bare',
  );
});

test('verification reports the account and rejects a bad key', async () => {
  const ok = await verifyDebridLinkKey('synthetic-key', async () => ({ data: { username: 'Amy', accountType: 1 } }));
  assert.deepEqual(ok, { valid: true, username: 'Amy', isPremium: true });
  const bad = await verifyDebridLinkKey('synthetic-key', async () => ({ error: 'badToken', status: 401 }));
  assert.equal(bad.valid, false);
  assert.match(bad.error, /Debrid-Link API key/);
  assert.equal(bad.status, 401);
});

test('the change probe covers the seedbox and the downloader', async () => {
  const request = async (_key, _method, path, options) => (path === '/seedbox/list'
    ? { data: [torrent({ id: 'a', status: 8 })], pagination: { pages: 3 } }
    : { data: [link({ id: 'w1', created: 1794592292 })], pagination: { pages: 2 } });
  assert.equal(await debridLinkProbe('synthetic-key', request), '3|a:8:100|a:8:100|2|w1:1794592292');
  // A downloader failure leaves the seedbox signature intact.
  const partial = async (_key, _method, path) => (path === '/seedbox/list'
    ? { data: [torrent({ id: 'a', status: 8 })], pagination: { pages: 3 } }
    : { error: 'nope', status: 503 });
  assert.equal(await debridLinkProbe('synthetic-key', partial), '3|a:8:100|a:8:100|-');
  assert.equal(await debridLinkProbe('synthetic-key', async () => ({ error: 'down', status: 503 })), null);
});
