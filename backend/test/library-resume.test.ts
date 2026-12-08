// @ts-nocheck
// The 2026-12-08 hosted crash loop: every boot resumed all persisted scopes and
// noteConfig() started one full provider scan per scope at once. RSS reached
// the 3 GB container limit and the kernel OOM-killed the process, so the same
// stampede repeated every few minutes. These tests pin the two guards: a
// resumed scope is not rewritten/scanned during resume, and its last sync is
// used as the probe baseline so it is not probed again immediately.
process.env.DATABASE_URL = 'postgres://synthetic.invalid/lelibrary';
process.env.LIBRARY_ENGINE = 'indexed';

const test = require('node:test');
const assert = require('node:assert');
const store = require('../src/library/store.ts');
const engine = require('../src/library/engine.ts');
const { decideSync } = require('../src/library/change-probe.ts');

test('resuming a persisted scope neither rewrites it nor starts a scan', async () => {
  const calls = { touch: 0, sync: 0, identity: 0 };
  const saved = {
    touchScope: store.touchScope,
    markScopeSyncing: store.markScopeSyncing,
    getIdentityVersion: store.getIdentityVersion,
  };
  store.touchScope = async () => { calls.touch += 1; };
  store.markScopeSyncing = async () => { calls.sync += 1; };
  store.getIdentityVersion = async () => { calls.identity += 1; return 0; };
  let rec = null;
  try {
    rec = engine.noteConfig(
      'synthetic-resume-token',
      { provider: 'torbox', torboxApiKey: 'synthetic-test-only' },
      { resuming: true },
    );
    assert.ok(rec, 'the scope is registered so the worker can pick it up');
    assert.equal(rec.lastSyncAt, 0, 'the resume path leaves timing to resumePersisted');
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(calls, { touch: 0, sync: 0, identity: 0 });
  } finally {
    store.touchScope = saved.touchScope;
    store.markScopeSyncing = saved.markScopeSyncing;
    store.getIdentityVersion = saved.getIdentityVersion;
    if (rec) engine._registry.delete(rec.scopeId);
  }
});

test('a resumed scope keeps its last sync as the probe baseline', () => {
  const now = Date.now();
  const syncedAt = now - 10_000;
  const timing = engine.resumeTiming({ last_sync_at: new Date(syncedAt).toISOString() });
  assert.equal(timing.lastSyncAt, syncedAt);
  assert.equal(timing.lastProbeAt, syncedAt);

  const policy = { now, intervalMs: 120_000, fullResyncMs: 600_000, activeProbeMs: 30_000 };
  // A recently active scope that synced 10 s ago is not probed again yet.
  assert.equal(decideSync({ ...policy, rec: { ...timing, lastRequestAt: now } }), 'skip');
  // Without the baseline (the old resume path) the same scope is probed at once.
  assert.equal(decideSync({ ...policy, rec: { lastSyncAt: syncedAt, lastRequestAt: now } }), 'probe');
});

test('resumeTiming tolerates a scope that has never synced', () => {
  assert.deepEqual(engine.resumeTiming({}), { lastSyncAt: 0, lastProbeAt: 0 });
});
