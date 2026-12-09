// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const { fetchExternalStreams, startExternalStreams } = require('../src/streams/streamAddons.ts');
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

test('KNABEN failures enter the same health map', async () => {
  health.resetSourceHealth();
  const originalGet = axios.get;
  let calls = 0;
  axios.get = async () => {
    calls += 1;
    const err: any = new Error('upstream down');
    err.response = { status: 500, headers: {} };
    throw err;
  };
  const runtime = {
    knabenMetadata: Promise.resolve({ title: 'The Matrix', year: 1999 }),
    token: 'synthetic-token', origin: 'https://qa.invalid',
  };
  try {
    const run = () => startExternalStreams(['knaben'], { pmApiKey: 'synthetic-pm' }, 'movie', 'tt0133093', 2000, runtime).promise;
    await run();
    await run();
    assert.equal(health.isCoolingDown('knaben', { pmApiKey: 'synthetic-pm' }), true);
    await run();
    assert.equal(calls, 2, 'a cooled-down KNABEN must not be called again');
  } finally {
    axios.get = originalGet;
    health.resetSourceHealth();
  }
});

test('native indexer failures enter the same health map', async () => {
  health.resetSourceHealth();
  const originalGet = axios.get;
  let calls = 0;
  axios.get = async () => {
    calls += 1;
    const err: any = new Error('index down');
    err.response = { status: 429, headers: {} };
    throw err;
  };
  const config = { pmApiKey: 'synthetic-pm' };
  const runtime = {
    knabenMetadata: Promise.resolve({ title: 'The Matrix', year: 1999 }),
    token: 'synthetic-token', origin: 'https://qa.invalid',
  };
  try {
    const run = () => startExternalStreams(['piratebay'], config, 'movie', 'tt0133093', 2000, runtime).promise;
    await run();
    assert.equal(health.isCoolingDown('piratebay', config), true, '429 should cool immediately');
    await run();
    assert.equal(calls, 1);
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

test('a budget timeout does not cool a community addon down', async () => {
  health.resetSourceHealth();
  const originalGet = axios.get;
  axios.get = async () => {
    const err: any = new Error('timeout of 3000ms exceeded');
    err.code = 'ECONNABORTED';
    throw err;
  };
  try {
    await fetchExternalStreams(['torrentio'], config, 'movie', 'tt0133093', 3000, {});
    await fetchExternalStreams(['torrentio'], config, 'movie', 'tt0133093', 3000, {});
    assert.equal(health.isCoolingDown('torrentio', config), false, 'a slow source is not a broken source');
  } finally {
    axios.get = originalGet;
    health.resetSourceHealth();
  }
});

test('a budget timeout does not cool a native indexer down', async () => {
  health.resetSourceHealth();
  const originalGet = axios.get;
  axios.get = async () => {
    const err: any = new Error('timeout of 3000ms exceeded');
    err.code = 'ECONNABORTED';
    throw err;
  };
  const runtime = {
    knabenMetadata: Promise.resolve({ title: 'The Matrix', year: 1999 }),
    token: 'synthetic-token', origin: 'https://qa.invalid',
  };
  try {
    const run = () => startExternalStreams(['piratebay'], { pmApiKey: 'synthetic-pm' }, 'movie', 'tt0133093', 3000, runtime).promise;
    await run();
    await run();
    assert.equal(health.isCoolingDown('piratebay', { pmApiKey: 'synthetic-pm' }), false);
  } finally {
    axios.get = originalGet;
    health.resetSourceHealth();
  }
});
