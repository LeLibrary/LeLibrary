// @ts-nocheck
// Freshness of owned stream lists (2026-12-11): a file that is already in the
// library must not hide behind a stream response cached before the sync. The
// discovery fingerprint now carries the scope's projection revision, so a sync
// that changed content invalidates the cached list and the owned bridge entry.
const test = require('node:test');
const assert = require('node:assert/strict');

const engine = require('../src/library/engine.ts');
const providers = require('../src/providers/index.ts');
const { discoveryStreamKeyParts } = require('../src/catalog/discovery.ts');

const config = { torboxApiKey: 'synthetic-freshness-key' };
const userKey = providers.getUserKey(config);

test('projectionKey reports the registered scope revision and 0 otherwise', () => {
  assert.equal(engine.projectionKey('not-a-scope'), 0);
  engine._registry.set(userKey, { catalogFp: 1234 });
  try {
    assert.equal(engine.projectionKey(userKey), 1234);
  } finally {
    engine._registry.delete(userKey);
  }
});

test('a library projection change changes the stream fingerprint', () => {
  engine._registry.set(userKey, { catalogFp: 1000 });
  const before = discoveryStreamKeyParts(config).fmtFp;
  engine._registry.set(userKey, { catalogFp: 2000 });
  const after = discoveryStreamKeyParts(config).fmtFp;
  engine._registry.delete(userKey);
  assert.notEqual(before, after);
});

test('a setup with no registered scope keeps a stable fingerprint', () => {
  engine._registry.delete(userKey);
  const first = discoveryStreamKeyParts(config).fmtFp;
  const second = discoveryStreamKeyParts(config).fmtFp;
  assert.equal(first, second);
});

export interface LibraryStreamFreshnessTestModule {};
