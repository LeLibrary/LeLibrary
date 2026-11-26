// @ts-nocheck
// Dead keys must fail fast: one 401/403 parks the exact key for a day, and no
// further provider call for it touches the network until then (or until the
// key changes, which is a different fingerprint). Raw keys never appear in
// stored state.
const test = require('node:test');
const assert = require('node:assert/strict');

const rejection = require('../src/providers/key-rejection.ts');

test('a fresh key is not rejected and has no strikes', () => {
  assert.equal(rejection.isRejected('torbox', 'tb-fresh-1'), false);
  assert.equal(rejection.strikes('torbox', 'tb-fresh-1'), 0);
});

test('a definitive rejection (401, bad key) parks at once for the cooldown window', () => {
  const now = Date.now();
  assert.deepEqual(rejection.noteRejection('torbox', 'tb-dead-1', true, now), { strikes: 1, parked: true });
  assert.equal(rejection.isRejected('torbox', 'tb-dead-1', now), true);
  assert.equal(rejection.strikes('torbox', 'tb-dead-1', now), 1);
  assert.equal(rejection.isRejected('torbox', 'tb-dead-1', now + rejection.REJECT_TTL_MS - 1), true);
  assert.equal(rejection.isRejected('torbox', 'tb-dead-1', now + rejection.REJECT_TTL_MS + 1), false);
  assert.equal(rejection.strikes('torbox', 'tb-dead-1', now + rejection.REJECT_TTL_MS + 1), 0);
});

test('a bare 403 only parks on the second strike: one blip must not park', () => {
  const now = Date.now();
  assert.deepEqual(rejection.noteRejection('torbox', 'tb-blip-1', false, now), { strikes: 1, parked: false });
  assert.equal(rejection.isRejected('torbox', 'tb-blip-1', now), false);
  const second = rejection.noteRejection('torbox', 'tb-blip-1', false, now + 1000);
  assert.deepEqual(second, { strikes: 2, parked: true });
  assert.equal(rejection.isRejected('torbox', 'tb-blip-1', now + 1000), true);
});

test('repeated rejections count strikes without sliding the window forever', () => {
  const now = Date.now();
  rejection.noteRejection('realdebrid', 'rd-dead-1', false, now);
  const second = rejection.noteRejection('realdebrid', 'rd-dead-1', false, now + 1000);
  assert.deepEqual(second, { strikes: 2, parked: true });
  assert.equal(rejection.strikes('realdebrid', 'rd-dead-1', now + 1000), 2);
});

test('a success clears the key so the next call goes to the network again', () => {
  const now = Date.now();
  rejection.noteRejection('alldebrid', 'ad-flaky-1', true, now);
  assert.equal(rejection.isRejected('alldebrid', 'ad-flaky-1', now), true);
  rejection.noteSuccess('alldebrid', 'ad-flaky-1');
  assert.equal(rejection.isRejected('alldebrid', 'ad-flaky-1', now), false);
  assert.equal(rejection.strikes('alldebrid', 'ad-flaky-1', now), 0);
});

test('keys are namespaced by provider and empty keys are ignored', () => {
  const now = Date.now();
  rejection.noteRejection('torbox', 'same-secret', true, now);
  assert.equal(rejection.isRejected('premiumize', 'same-secret', now), false);
  assert.equal(rejection.noteRejection('torbox', '', now), null);
  assert.equal(rejection.isRejected('torbox', '', now), false);
  rejection.noteSuccess('torbox', 'same-secret');
});

test('fingerprints never contain the raw key', () => {
  const fp = rejection.fingerprint('torbox', 'tb-super-secret-value');
  assert.match(fp, /^[0-9a-f]{64}$/);
  assert.ok(!fp.includes('tb-super-secret-value'));
  assert.equal(rejection.fingerprint('torbox', ''), null);
});

test('dispatch fails fast for a parked key without touching the network', async () => {
  const providers = require('../src/providers/index.ts');
  const key = `tb-parked-${Date.now()}`;
  rejection.noteRejection('torbox', key, true);
  const config = { provider: 'torbox', torboxApiKey: key };
  await assert.rejects(
    providers.fetchDownloads(config, { only: ['torbox'], useCache: false }),
    (err) => {
      assert.match(String(err && err.message), /TorBox authentication failed \(rejected\)/);
      return true;
    },
  );
  rejection.noteSuccess('torbox', key);
});

test('a normalized auth error classifies as a key rejection for the engine pause', async () => {
  const { isKeyRejection } = require('../src/providers/key-check.ts');
  assert.equal(isKeyRejection('TorBox authentication failed (rejected)'), true);
  assert.equal(isKeyRejection('Real-Debrid authentication failed'), true);
});

test('rejectedProviders lists only parked debrid providers with a key', () => {
  const providers = require('../src/providers/index.ts');
  const key = `tb-list-${Date.now()}`;
  const config = { provider: 'torbox,realdebrid', torboxApiKey: key, rdApiKey: 'rd-live-ok' };
  assert.deepEqual(providers.rejectedProviders(config), [], 'nothing parked yet');
  rejection.noteRejection('torbox', key, true);
  assert.deepEqual(providers.rejectedProviders(config), ['torbox']);
  // No key configured means nothing to park, even with a rejection recorded.
  assert.deepEqual(providers.rejectedProviders({ provider: 'torbox' }), []);
  rejection.noteSuccess('torbox', key);
  assert.deepEqual(providers.rejectedProviders(config), []);
});

test('a lone bare 403 desensitizes: no pause, no banner, but the strike counts', async () => {
  const { isKeyRejection } = require('../src/providers/key-check.ts');
  const key = `tb-blip-${Date.now()}`;
  rejection.noteRejection('torbox', key, false);
  assert.equal(rejection.isRejected('torbox', key), false, 'one strike does not park');
  assert.equal(isKeyRejection('TorBox request failed'), false, 'desensitized message never classifies');
  rejection.noteRejection('torbox', key, false);
  assert.equal(rejection.isRejected('torbox', key), true, 'second strike parks');
  rejection.noteSuccess('torbox', key);
});
