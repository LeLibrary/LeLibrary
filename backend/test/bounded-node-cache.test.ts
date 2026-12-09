// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert');
const NodeCache = require('node-cache');
const { boundNodeCache } = require('../src/runtime/bounded-node-cache.ts');

test('a bounded node cache evicts the oldest key instead of throwing', () => {
  const cache = boundNodeCache(new NodeCache({ stdTTL: 60, checkperiod: 0 }), 3);
  cache.set('a', 1);
  cache.set('b', 2);
  cache.set('c', 3);
  assert.deepEqual(cache.keys().sort(), ['a', 'b', 'c']);
  cache.set('d', 4);
  assert.deepEqual(cache.keys().sort(), ['b', 'c', 'd']);
  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.get('d'), 4);
});

test('rewriting an existing key does not evict another entry', () => {
  const cache = boundNodeCache(new NodeCache({ stdTTL: 60, checkperiod: 0 }), 2);
  cache.set('a', 1);
  cache.set('b', 2);
  cache.set('a', 3);
  assert.equal(cache.get('a'), 3);
  assert.equal(cache.get('b'), 2);
  assert.equal(cache.keys().length, 2);
});
