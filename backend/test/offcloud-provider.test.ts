// @ts-nocheck
// Offcloud adapter: cloud history is the library, explore lists each file.
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getOffcloudDownloads,
  getOffcloudFiles,
  getOffcloudStreamLink,
  offcloudProbe,
  verifyOffcloudKey,
  addOffcloudUrl,
} = require('../src/providers/offcloud.ts');

const history = (overrides = {}) => ({
  requestId: '5f1d7b9c8a2b3c4d5e6f7a8b',
  fileName: 'Some.Movie.2025.2160p.mkv',
  fileSize: 1234567890,
  status: 'downloaded',
  originalLink: 'magnet:?xt=urn:btih:89bd1572ff0b5697a256e0e14fc62e3032756ff8&dn=Some.Movie',
  createdOn: '2026-11-26T18:00:00.000Z',
  ...overrides,
});

test('cloud history becomes library items, completed entries only', async () => {
  const request = async (_key, method, path) => {
    assert.equal(method, 'GET');
    assert.equal(path, '/cloud/history');
    return {
      data: [
        history(),
        history({ requestId: 'downloading', status: 'created' }),
        history({ requestId: 'failed', status: 'error' }),
        history({ requestId: 'hoster', originalLink: 'https://host.example/file.mkv', fileName: 'Hoster.Movie.mkv' }),
      ],
    };
  };
  const items = await getOffcloudDownloads('synthetic-key', request);
  assert.equal(items.length, 2);
  assert.equal(items[0].id, '5f1d7b9c8a2b3c4d5e6f7a8b');
  assert.equal(items[0].source, 'offcloud');
  assert.equal(items[0].hash, '89bd1572ff0b5697a256e0e14fc62e3032756ff8');
  assert.equal(items[0].size, 1234567890);
  assert.equal(items[0].created_at, '2026-11-26T18:00:00.000Z');
  assert.equal(items[1].hash, undefined);
});

test('explore detailed files map to stable ids, names and sizes', async () => {
  const url = 'https://cloud.example/dl/Show/Season%201/S01E01.mkv';
  const request = async (_key, method, path, options) => {
    assert.equal(method, 'GET');
    assert.equal(path, '/cloud/explore/abc123');
    assert.equal(options.params.format, 'detailed');
    return { data: { files: [{ path: 'Show/Season 1/S01E01.mkv', size: 987654321, url }] } };
  };
  const files = await getOffcloudFiles('synthetic-key', 'abc123', request);
  assert.equal(files.length, 1);
  assert.equal(files[0].name, 'S01E01.mkv');
  assert.equal(files[0].size, 987654321);
  assert.match(files[0].id, /^[A-Za-z0-9_-]+$/);
  const stream = await getOffcloudStreamLink('synthetic-key', 'abc123', files[0].id, request);
  assert.equal(stream, url);
});

test('an older explore array of URLs still works', async () => {
  const url = 'https://cloud.example/dl/Film.2025.mkv';
  const request = async () => ({ data: [url] });
  const files = await getOffcloudFiles('synthetic-key', 'old', request);
  assert.deepEqual(files.map((file) => file.name), ['Film.2025.mkv']);
  assert.equal(await getOffcloudStreamLink('synthetic-key', 'old', files[0].id, request), url);
});

test('NOAUTH is an authentication failure, not a generic error', async () => {
  await assert.rejects(
    getOffcloudDownloads('synthetic-key-auth', async () => ({ error: 'NOAUTH', status: 401 })),
    (err) => err.message === 'Offcloud authentication failed' && !err.message.includes('synthetic-key'),
  );
  await assert.rejects(
    getOffcloudFiles('synthetic-key-auth', 'x', async () => ({ error: 'NOAUTH', status: 401 })),
    /authentication failed/,
  );
});

test('verification accepts an account and rejects NOAUTH', async () => {
  const ok = await verifyOffcloudKey('synthetic-key', async () => ({ data: { email: 'user@example.com' } }));
  assert.deepEqual(ok, { valid: true, username: 'user@example.com' });
  const bad = await verifyOffcloudKey('synthetic-key', async () => ({ error: 'NOAUTH', status: 401 }));
  assert.equal(bad.valid, false);
  assert.match(bad.error, /Offcloud API key/);
});

test('adding a URL returns the request id', async () => {
  const request = async (_key, method, path, options) => {
    assert.equal(method, 'POST');
    assert.equal(path, '/cloud');
    assert.match(options.json.url, /^magnet:/);
    return { data: { requestId: 'new-id' } };
  };
  assert.equal(await addOffcloudUrl('synthetic-key', 'magnet:?xt=urn:btih:abc', request), 'new-id');
});

test('the change probe is a history signature', async () => {
  const request = async () => ({ data: [history({ requestId: 'a' }), history({ requestId: 'b', status: 'created' })] });
  assert.equal(await offcloudProbe('synthetic-key', request), '2|a:downloaded|b:created');
  assert.equal(await offcloudProbe('synthetic-key', async () => ({ error: 'down', status: 503 })), null);
});
