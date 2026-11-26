// @ts-nocheck
// Debrid-Link adapter: the seedbox is the library. Synthetic payloads only.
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

test('seedbox torrents become library downloads, complete ones only', async () => {
  const calls = [];
  const request = async (key, method, path, options) => {
    calls.push({ key, method, path, options });
    return {
      data: [
        torrent(),
        torrent({ id: 'downloading', status: 4, downloadPercent: 42 }),
        torrent({ id: 'paused', status: 0 }),
        torrent({ id: 'finished', status: 100, name: 'Finished.Movie' }),
        { id: 'no-status', name: 'Unknown' },
      ],
      pagination: { page: 0, pages: 1, next: -1, previous: -1 },
    };
  };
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

test('pagination follows next and stops at the last page', async () => {
  const pages = [];
  const request = async (_key, _method, _path, options) => {
    pages.push(options.params.page);
    if (options.params.page === 0) return { data: [torrent({ id: 'a' })], pagination: { next: 1 } };
    return { data: [torrent({ id: 'b' })], pagination: { next: -1 } };
  };
  const items = await getDebridLinkDownloads('synthetic-key', request);
  assert.deepEqual(pages, [0, 1]);
  assert.deepEqual(items.map((item) => item.id), ['a', 'b']);
});

test('a rejected key becomes authentication wording, never the provider body', async () => {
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

test('verification reports the account and rejects a bad key', async () => {
  const ok = await verifyDebridLinkKey('synthetic-key', async () => ({ data: { username: 'Amy', accountType: 1 } }));
  assert.deepEqual(ok, { valid: true, username: 'Amy', isPremium: true });
  const bad = await verifyDebridLinkKey('synthetic-key', async () => ({ error: 'badToken', status: 401 }));
  assert.equal(bad.valid, false);
  assert.match(bad.error, /Debrid-Link API key/);
  assert.equal(bad.status, 401);
});

test('the change probe is a short signature of the newest page', async () => {
  const request = async () => ({ data: [torrent({ id: 'a', status: 8 })], pagination: { pages: 3 } });
  assert.equal(await debridLinkProbe('synthetic-key', request), '3|a:8:100|a:8:100');
  assert.equal(await debridLinkProbe('synthetic-key', async () => ({ error: 'down', status: 503 })), null);
});
