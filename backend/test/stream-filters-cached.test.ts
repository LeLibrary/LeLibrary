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

test('provider tags in the addon name decide cache status (issue #29)', () => {
  // Torrentio/Meteor/Jackettio/AIOStreams: "[PM+] " cached, "[PM download] "
  // not. behaviorHints.filename exists, so the name must still be read.
  const torrentioCached = { name: '[PM+] Torrentio\n1080p', behaviorHints: { filename: 'Film.2024.1080p.WEB.mkv' } };
  const torrentioUncached = { name: '[PM download] Torrentio\n1080p', behaviorHints: { filename: 'Film.2024.1080p.WEB.mkv' } };
  const meteorP2P = { name: '[P2P] Meteor\n2160p', behaviorHints: { filename: 'Film.2024.2160p.mkv' } };
  const kept = applyStreamFilters([torrentioCached, torrentioUncached, meteorP2P], { cachedOnly: true, cachedOnlyStrict: true });
  assert.deepEqual(kept, [torrentioCached]);
  // Without strict, the unknown P2P row survives and only the uncached one goes.
  const loose = applyStreamFilters([torrentioCached, torrentioUncached, meteorP2P], { cachedOnly: true });
  assert.deepEqual(loose, [torrentioCached, meteorP2P]);
});

test('an uncached marker wins over the word CACHED inside it', () => {
  const marked = { name: 'Comet\nNot Cached 1080p', behaviorHints: { filename: 'Film.1080p.mkv' } };
  assert.deepEqual(applyStreamFilters([marked], { cachedOnly: true, cachedOnlyStrict: true }), []);
});

test('no cache flags keeps everything', () => {
  assert.equal(applyStreamFilters([cached, uncached, unknown], {}).length, 3);
});

export interface StreamFiltersCachedTestModule {};
