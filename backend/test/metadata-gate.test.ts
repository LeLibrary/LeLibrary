// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');

const { hasMetadata } = require('../src/catalog/metadata-gate.ts');

const key = 'synthetic-tmdb';

test('a Nuvio Usenet setup needs no debrid provider (2026-12-02 report)', () => {
  // The reported setup: usenet mode, valid TMDB key, provider null.
  assert.equal(hasMetadata({ config: { nuvioUsenet: true, tmdbApiKey: key }, activeProviders: 0 }), true);
  assert.equal(hasMetadata({ config: { nuvioUsenet: true, tmdbApiKey: key }, activeProviders: 0, customStreams: true }), true);
});

test('a normal setup still needs a provider', () => {
  assert.equal(hasMetadata({ config: { tmdbApiKey: key }, activeProviders: 0 }), false);
  assert.equal(hasMetadata({ config: { tmdbApiKey: key }, activeProviders: 1 }), true);
});

test('meta also unlocks on its own custom streams, catalogues do not', () => {
  // A mapping-only install has no provider but still needs title pages.
  assert.equal(hasMetadata({ config: { tmdbApiKey: key }, activeProviders: 0, customStreams: true }), true);
  // Catalogue rows stay provider/usenet only, as before.
  assert.equal(hasMetadata({ config: { tmdbApiKey: key }, activeProviders: 0, customStreams: false }), false);
});

test('no TMDB key means no metadata, whatever else is set', () => {
  assert.equal(hasMetadata({ config: { nuvioUsenet: true }, activeProviders: 0 }), false);
  assert.equal(hasMetadata({ config: {}, activeProviders: 3 }), false);
  assert.equal(hasMetadata({ config: null, activeProviders: 3 }), false);
});
