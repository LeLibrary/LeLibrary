// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');
const health = require('../src/streams/source-health.ts');

const config = { tmdbApiKey: 'synthetic-tmdb', streamAddons: ['yts'] };

test('two failures cool a source down, one success clears it', () => {
  health.resetSourceHealth();
  const now = 1_000_000;
  health.recordOutcome('yts', config, 'error', undefined, now);
  assert.equal(health.isCoolingDown('yts', config, now), false);
  health.recordOutcome('yts', config, 'ratelimit', 0, now);
  assert.equal(health.isCoolingDown('yts', config, now), true);
  health.recordOutcome('yts', config, 'ok', undefined, now);
  assert.equal(health.isCoolingDown('yts', config, now), false);
});

test('Retry-After sets the cooldown and is capped', () => {
  health.resetSourceHealth();
  const now = 2_000_000;
  health.recordOutcome('yts', config, 'ratelimit', 90_000, now);
  assert.equal(health.isCoolingDown('yts', config, now + 89_000), true);
  assert.equal(health.isCoolingDown('yts', config, now + 91_000), false);
  health.recordOutcome('yts', config, 'ratelimit', 99_000_000, now);
  assert.equal(health.isCoolingDown('yts', config, now + health.MAX_COOLDOWN_MS + 1), false);
});

test('health is per source and per config fingerprint, and stores no key values', () => {
  health.resetSourceHealth();
  health.recordOutcome('yts', config, 'error');
  health.recordOutcome('yts', config, 'error');
  assert.equal(health.isCoolingDown('yts', config), true);
  assert.equal(health.isCoolingDown('knaben', config), false);
  assert.equal(health.isCoolingDown('yts', { ...config, streamPreset: 'fast' }), false);
  assert.equal(JSON.stringify(health.sourceHealthSnapshot()).includes('synthetic-tmdb'), false);
});
