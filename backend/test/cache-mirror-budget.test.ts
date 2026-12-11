// @ts-nocheck
// The in-memory cache mirror used to be capped by key count only. On the hosted
// instance that grew old_space past 1.2 GB (measured 2026-12-11) because a
// catalog page or series meta is hundreds of KB, and the process hit its heap
// limit every hour or two. These tests pin the byte budget, the single-value
// cap, and the durable setMem() entries that must never be evicted.
process.env.MEM_CACHE_MAX_BYTES = String(200 * 1024);
process.env.MEM_CACHE_MAX_ENTRY_BYTES = String(64 * 1024);
process.env.MEM_CACHE_MAX_KEYS = '100';

const test = require('node:test');
const assert = require('node:assert/strict');
const cache = require('../src/runtime/cache.ts');

const blob = (bytes) => ({ blob: 'x'.repeat(bytes) });
const prefix = 'mirror-budget:';

async function reset() {
  await cache.delPattern(`${prefix}*`);
}

test('the mirror evicts the oldest entries to stay inside its byte budget', async () => {
  await reset();
  const keys = [];
  for (let index = 0; index < 10; index += 1) {
    const key = `${prefix}${index}`;
    keys.push(key);
    await cache.set(key, blob(40000), 60);
  }
  const stats = cache.memoryStats();
  assert.ok(stats.estimatedValueBytes <= 200 * 1024, `bytes=${stats.estimatedValueBytes}`);
  assert.ok(stats.keys < 10, `keys=${stats.keys}`);
  assert.equal(await cache.get(keys[0]), null, 'the oldest entry should be gone');
  assert.ok(await cache.get(keys[9]), 'the newest entry should still be mirrored');
});

test('a single oversized value stays in Redis and never takes a mirror slot', async () => {
  await reset();
  await cache.set(`${prefix}small`, blob(1000), 60);
  const before = cache.memoryStats();
  await cache.set(`${prefix}huge`, blob(70000), 60);
  const after = cache.memoryStats();
  assert.equal(await cache.get(`${prefix}huge`), null);
  assert.ok(await cache.get(`${prefix}small`));
  assert.equal(after.keys, before.keys);
  assert.ok(after.estimatedValueBytes < 4096, `bytes=${after.estimatedValueBytes}`);
});

test('durable setMem entries survive budget pressure', async () => {
  await reset();
  cache.setMem(`${prefix}forced`, blob(5000), 60);
  for (let index = 0; index < 10; index += 1) {
    await cache.set(`${prefix}${index}`, blob(40000), 60);
  }
  assert.ok(await cache.get(`${prefix}forced`), 'operator data must not be evicted');
  assert.ok(cache.memoryStats().estimatedValueBytes <= 200 * 1024 + 6000);
});

test('rewriting a key replaces its accounting instead of doubling it', async () => {
  await reset();
  await cache.set(`${prefix}rw`, blob(2000), 60);
  const middle = cache.memoryStats().estimatedValueBytes;
  await cache.set(`${prefix}rw`, blob(10000), 60);
  const after = cache.memoryStats().estimatedValueBytes;
  assert.ok(after > middle, 'the larger value should be counted');
  assert.ok(after - middle < 10000, `delta=${after - middle}`);
});

test('diagnostics report the real byte total and the configured ceilings', () => {
  const stats = cache.memoryStats();
  assert.equal(stats.maxBytes, 200 * 1024);
  assert.equal(stats.maxEntryBytes, 64 * 1024);
  assert.ok(Number.isFinite(stats.estimatedValueBytes));
});

export interface CacheMirrorBudgetTestModule {};
