// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert');
const { createGate } = require('../src/library/gate.ts');

test('a gate caps concurrent work and still runs every queued task', async () => {
  const gate = createGate(2);
  let active = 0;
  let peak = 0;
  const done = [];
  await Promise.all(Array.from({ length: 9 }, (_, i) => gate(async () => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    done.push(i);
    active -= 1;
  })));
  assert.equal(peak, 2);
  assert.deepEqual(done.sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
});

test('a gate frees its slot when a task rejects', async () => {
  const gate = createGate(1);
  await assert.rejects(gate(async () => { throw new Error('boom'); }), /boom/);
  assert.equal(await gate(async () => 'ok'), 'ok');
});

test('a gate never starts more than one task when limited to one', async () => {
  const gate = createGate(1);
  let active = 0;
  let peak = 0;
  await Promise.all([0, 1, 2].map(() => gate(async () => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 1));
    active -= 1;
  })));
  assert.equal(peak, 1);
});
