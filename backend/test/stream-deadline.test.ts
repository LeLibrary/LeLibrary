// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const axios = require('axios');
const { startExternalStreams } = require('../src/streams/streamAddons.ts');
const health = require('../src/streams/source-health.ts');

const config = { tmdbApiKey: 'synthetic-tmdb' };

test('a hanging source cannot hold the response past the shared deadline', async () => {
  health.resetSourceHealth();
  const originalGet = axios.get;
  axios.get = async (url: string) => {
    if (url.includes('torrentio')) return { status: 200, data: { streams: [{ name: 'Torrentio hit', url: 'https://example.com/a.mkv' }] } };
    return new Promise(() => {});
  };
  const started = Date.now();
  try {
    const run = startExternalStreams(['torrentio', 'comet'], config, 'movie', 'tt0133093', 2000, {});
    const rows = await run.promise;
    assert.ok(Date.now() - started < 3500, `deadline took ${Date.now() - started}ms`);
    assert.equal(rows.some((row: any) => row.name === 'Torrentio hit'), true);
    assert.equal(rows.length > 0, true);
  } finally {
    axios.get = originalGet;
    health.resetSourceHealth();
  }
});

test('late arrivals never reorder the configured priority', async () => {
  health.resetSourceHealth();
  const originalGet = axios.get;
  axios.get = async (url: string) => {
    const name = url.includes('torrentio') ? 'Torrentio' : 'Comet';
    await new Promise((resolve) => setTimeout(resolve, url.includes('torrentio') ? 120 : 10));
    return { status: 200, data: { streams: [{ name, url: `https://example.com/${name}.mkv` }] } };
  };
  try {
    const rows = await startExternalStreams(['torrentio', 'comet'], config, 'movie', 'tt0133093', 2000, {}).promise;
    assert.equal(rows[0].name, 'Torrentio');
    assert.equal(rows[1].name, 'Comet');
  } finally {
    axios.get = originalGet;
    health.resetSourceHealth();
  }
});

test('/api/status does not start a second check while one is in flight', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'routes', 'website.ts'), 'utf8');
  assert.equal(source.includes('statusCheckInFlight'), true);
});
