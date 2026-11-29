// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');

const { applyStreamFilters } = require('../src/catalog/discovery.ts');

const cached = { isCached: true, behaviorHints: { filename: 'Film.2024.1080p.WEB.mkv' }, name: 'Film [TORBOX]' };
const uncached = { isCached: false, behaviorHints: { filename: 'Film.2024.1080p.WEB.mkv' }, name: 'Film [TORBOX]' };
const unknown = { behaviorHints: { filename: 'Film.2024.1080p.WEB.mkv' }, name: 'Film [KNABEN]' };

test('cached-only drops positively uncached rows but keeps unknown ones', () => {
  const kept = applyStreamFilters([cached, uncached, unknown], { cachedOnly: true });
  assert.equal(kept.length, 2);
  assert.ok(kept.includes(cached) && kept.includes(unknown));
});

test('strict cached-only also drops unknown-status rows', () => {
  const kept = applyStreamFilters([cached, uncached, unknown], { cachedOnly: true, cachedOnlyStrict: true });
  assert.deepEqual(kept, [cached]);
});

test('no cache flags keeps everything', () => {
  assert.equal(applyStreamFilters([cached, uncached, unknown], {}).length, 3);
});

export interface StreamFiltersCachedTestModule {};
