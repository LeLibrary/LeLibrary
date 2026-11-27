// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');

const axios = require('axios');
const providers = require('../src/providers/index.ts');
const { resolveKnabenPlayback, resolveIndexerPlayback } = require('../src/streams/knabenPlayback.ts');

test('Offcloud resolves a picked magnet from its instant cache (synthetic keys only)', async () => {
  const hash = 'a'.repeat(40);
  const originalPost = axios.post;
  const originalGet = axios.get;
  const originalFetchDownloads = providers.fetchDownloads;
  providers.fetchDownloads = async () => [];
  axios.post = async (url) => {
    assert.match(String(url), /^https:\/\/offcloud\.com\/api\//);
    return { data: { files: [{ name: 'Release.S01E01.mkv', url: 'https://offcloud.example/delivery/file.mkv', size: 123 }] } };
  };
  try {
    const url = await resolveKnabenPlayback({
      config: { provider: 'offcloud', ocApiKey: 'synthetic-offcloud-key' },
      provider: 'offcloud', hash, name: 'Release S01E01', season: 1, episode: 1,
      magnet: `magnet:?xt=urn:btih:${hash}&dn=Release`,
    });
    assert.equal(url, 'https://offcloud.example/delivery/file.mkv');
    const alias = await resolveIndexerPlayback({
      config: { provider: 'offcloud', ocApiKey: 'synthetic-offcloud-key' },
      provider: 'offcloud', hash, name: 'Release S01E01', season: 1, episode: 1,
      magnet: `magnet:?xt=urn:btih:${hash}&dn=Release`,
    });
    assert.equal(alias, 'https://offcloud.example/delivery/file.mkv');
  } finally {
    axios.post = originalPost;
    axios.get = originalGet;
    providers.fetchDownloads = originalFetchDownloads;
  }
});

test('Offcloud playback fails closed without a key or for unknown providers', async () => {
  const hash = 'b'.repeat(40);
  const originalFetchDownloads = providers.fetchDownloads;
  providers.fetchDownloads = async () => [];
  try {
    assert.equal(await resolveKnabenPlayback({ config: {}, provider: 'offcloud', hash, name: 'x' }), null);
    assert.equal(await resolveKnabenPlayback({ config: { ocApiKey: 'synthetic' }, provider: 'nope', hash, name: 'x' }), null);
  } finally {
    providers.fetchDownloads = originalFetchDownloads;
  }
});

export interface KnabenOffcloudTestModule {};
