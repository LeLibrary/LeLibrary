// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveRevealAllKeys } = require('../src/routes/setup.ts');

const opened = {
  hasPassword: true,
  keys: {
    torboxApiKey: 'synthetic-torbox',
    tmdbApiKey: 'synthetic-tmdb',
    stremthruAuth: 'synthetic-user:synthetic-password',
    easynewsPass: 'synthetic-easynews',
  },
};

test('bulk reveal returns one map of only the saved, revealable services', () => {
  const out = resolveRevealAllKeys(opened, ['torboxApiKey', 'tmdbApiKey', 'rdApiKey', 'easynewsPass', 'stremthruAuth', 'not-a-service']);
  assert.deepEqual(out.keys, {
    torboxApiKey: 'synthetic-torbox',
    tmdbApiKey: 'synthetic-tmdb',
    stremthruAuth: 'synthetic-user:••••',
  });
  assert.equal('easynewsPass' in out.keys, false, 'Easynews credentials stay sealed');
});

test('bulk reveal on a passwordless setup returns nothing', () => {
  const out = resolveRevealAllKeys({ ...opened, hasPassword: false }, ['torboxApiKey']);
  assert.deepEqual(out.keys, {});
});

test('a stremthru token without a user separator is fully masked', () => {
  const out = resolveRevealAllKeys({ hasPassword: true, keys: { stremthruAuth: 'synthetic' } }, ['stremthruAuth']);
  assert.equal(out.keys.stremthruAuth, '••••');
});
