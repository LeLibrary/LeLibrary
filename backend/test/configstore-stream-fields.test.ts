// @ts-nocheck
// The Redis stream-settings store is a supplement to the token/setup config.
// Every field the edit page writes must be on this list or it silently never
// persists for legacy token installs: "Strictly cached" was missing, so the
// switch looked saved but reached the stream route unset (found while fixing
// issue #38).
const test = require('node:test');
const assert = require('node:assert/strict');
const { STREAM_FIELDS } = require('../src/runtime/configstore.ts');

const FILTER_FIELDS = [
  'filterResolutions', 'filterResOrder', 'filterQualities', 'filterSources',
  'filterCodecs', 'filterHdr', 'filterAudio', 'filterExcludeAudioLanguages', 'filterMinSize', 'filterMaxSize',
  'filterCachedOnly', 'filterCachedStrict',
];

test('every saved playback filter field reaches the stream settings store', () => {
  for (const field of FILTER_FIELDS) {
    assert.ok(STREAM_FIELDS.includes(field), `${field} missing from STREAM_FIELDS`);
  }
});

export interface ConfigstoreFieldsTestModule {};
