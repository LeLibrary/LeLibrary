// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert');
const { rotateSlice } = require('../src/library/util.ts');

test('a rotating slice covers every scope in bounded passes', () => {
  const list = Array.from({ length: 10 }, (_, i) => i);
  const seen = new Set();
  let cursor = 0;
  for (let pass = 0; pass < 3; pass += 1) {
    const slice = rotateSlice(list, cursor, 4);
    cursor = slice.cursor;
    for (const item of slice.items) seen.add(item);
  }
  assert.deepEqual([...seen].sort((a, b) => a - b), list);
});

test('a rotating slice wraps at the end and handles small or empty lists', () => {
  const list = ['a', 'b', 'c'];
  assert.deepEqual(rotateSlice(list, 2, 2).items, ['c', 'a']);
  assert.equal(rotateSlice(list, 2, 2).cursor, 1);
  assert.deepEqual(rotateSlice(list, 0, 10).items, list, 'limit larger than the list');
  assert.deepEqual(rotateSlice([], 5, 2), { items: [], cursor: 0 });
  assert.deepEqual(rotateSlice(list, -1, 1).items, ['c'], 'negative cursors are normalised');
});
