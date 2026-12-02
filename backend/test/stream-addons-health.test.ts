// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const { fetchExternalStreams } = require('../src/streams/streamAddons.ts');
const health = require('../src/streams/source-health.ts');

const config = { tmdbApiKey: 'synthetic-tmdb' };

test('403/429 count as failures and cool a source down', async () => {
  health.resetSourceHealth();
  const originalGet = axios.get;
  let calls = 0;
  axios.get = async () => {
    calls += 1;
    const err: any = new Error('forbidden');
    err.response = { status: 403, headers: {} };
    throw err;
  };
  try {
    await fetchExternalStreams(['torrentio'], config, 'movie', 'tt0133093', 5000, {});
    await fetchExternalStreams(['torrentio'], config, 'movie', 'tt0133093', 5000, {});
    assert.equal(health.isCoolingDown('torrentio', config), true);
    await fetchExternalStreams(['torrentio'], config, 'movie', 'tt0133093', 5000, {});
    assert.equal(calls, 2, 'a cooled-down source must not be called again');
  } finally {
    axios.get = originalGet;
    health.resetSourceHealth();
  }
});

test('a successful source emits one outcome with its duration and row count', async () => {
  health.resetSourceHealth();
  const originalGet = axios.get;
  axios.get = async () => ({ status: 200, data: { streams: [{ name: 'A', url: 'https://example.com/a.mkv' }] } });
  const events: any[] = [];
  try {
    const rows = await fetchExternalStreams(['torrentio'], config, 'movie', 'tt0133093', 5000, {
      logger: (event: any) => events.push(event),
    });
    assert.equal(rows.length, 1);
    const event = events.find((entry) => entry.source === 'torrentio');
    assert.equal(event.outcome, 'ok');
    assert.equal(event.count, 1);
    assert.equal(typeof event.durationMs, 'number');
    assert.equal(health.isCoolingDown('torrentio', config), false);
  } finally {
    axios.get = originalGet;
    health.resetSourceHealth();
  }
});
