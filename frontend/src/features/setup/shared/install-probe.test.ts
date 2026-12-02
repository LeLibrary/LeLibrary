import { describe, expect, it } from 'vitest';
import { probeInstall } from './install-probe';

function jsonResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

const manifest = {
  id: 'dev.lelibrary.uk',
  version: '6.3.0',
  catalogs: [
    { type: 'movie', id: 'll-trending', name: 'Trending' },
    { type: 'series', id: 'll-popular', name: 'Popular' },
  ],
  resources: [],
};

describe('install probe', () => {
  it('reports a reachable manifest and its catalogue count', async () => {
    const requests: string[] = [];
    const fakeFetch = async (url: string) => {
      requests.push(url);
      return url.endsWith('/manifest.json') ? jsonResponse(manifest) : jsonResponse({ metas: [] });
    };
    const out = await probeInstall('https://dev.example/abc.manifest/manifest.json', fakeFetch as typeof fetch);
    expect(out.state).toBe('ok');
    expect(out.catalogues).toBe(2);
    expect(requests).toHaveLength(2);
    expect(requests[1]).toContain('/catalog/movie/ll-trending.json');
  });

  it('explains an empty catalogue list instead of claiming success', async () => {
    const fakeFetch = async () => jsonResponse({ ...manifest, catalogs: [] });
    const out = await probeInstall('https://dev.example/abc/manifest.json', fakeFetch as typeof fetch);
    expect(out.state).toBe('no-catalogues');
    expect(out.catalogues).toBe(0);
  });

  it('reports an unreachable manifest', async () => {
    const fakeFetch = async () => { throw new Error('offline'); };
    const out = await probeInstall('https://dev.example/abc/manifest.json', fakeFetch as typeof fetch);
    expect(out.state).toBe('unreachable');
  });

  it('reports missing keys when the catalogue refuses to build', async () => {
    const fakeFetch = async (url: string) => url.endsWith('/manifest.json')
      ? jsonResponse(manifest)
      : jsonResponse({ metas: [], error: 'missing_keys' });
    const out = await probeInstall('https://dev.example/abc/manifest.json', fakeFetch as typeof fetch);
    expect(out.state).toBe('no-keys');
  });
});
