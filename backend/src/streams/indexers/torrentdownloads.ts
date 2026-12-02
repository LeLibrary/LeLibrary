// TorrentDownloads search (public site, no key). The result list links to
// detail pages that carry the magnet, so the top few are fetched in parallel
// and capped by the caller's deadline. Playback resolves through the user's
// own debrid account and 302-redirects.
const axios = require('axios');

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
const BASE = 'https://www.torrentdownloads.pro';

function buildQuery(media: any): string | null {
  const title = String(media?.title || '').trim();
  if (!title) return null;
  const parts = [title];
  if (media?.year) parts.push(String(media.year));
  if (media?.type === 'series' && Number.isFinite(Number(media?.season)) && Number.isFinite(Number(media?.episode))) {
    parts.push(`S${String(media.season).padStart(2, '0')}E${String(media.episode).padStart(2, '0')}`);
  }
  return parts.join(' ');
}

// Pure: list page -> { path, name } rows. Exported for tests (no network).
function parseList(html: any, limit = 8): any[] {
  const text = String(html || '');
  const out = [];
  const seen = new Set();
  const row = /<a[^>]*href="(\/torrent\/\d+\/[^"#]*)"[^>]*>([^<]*)<\/a>/g;
  let match;
  while ((match = row.exec(text)) && out.length < limit) {
    const href = match[1];
    const name = String(match[2] || '').trim().slice(0, 300);
    if (!name || seen.has(href)) continue;
    seen.add(href);
    out.push({ path: href, name });
  }
  return out;
}

// Pure: detail page -> { hash, name } or null. Exported for tests.
function parseDetail(html: any): any {
  const match = /magnet:\?xt=urn:btih:([a-fA-F0-9]{40})/.exec(String(html || ''));
  if (!match) return null;
  const title = /<title>([^<]*)<\/title>/i.exec(String(html || ''));
  return {
    hash: match[1].toLowerCase(),
    name: String(title?.[1] || '').replace(/\s*-\s*Torrent Download\s*$/i, '').trim().slice(0, 300),
  };
}

async function fetchTorrentDownloads(media: any, timeoutMs = 8000, limit = 8, onOutcome?: (err: any) => void): Promise<any[]> {
  const query = buildQuery(media);
  if (!query) return [];
  try {
    const list = await axios.get(`${BASE}/search/`, {
      params: { search: query },
      timeout: timeoutMs,
      maxContentLength: 4 * 1024 * 1024,
      maxRedirects: 3,
      validateStatus: (s: any) => s >= 200 && s < 300,
      headers: { 'User-Agent': UA, Accept: 'text/html' },
    });
    if (typeof list.data !== 'string') return [];
    const rows = parseList(list.data, limit);
    if (!rows.length) return [];
    const details = await Promise.all(rows.map(async (row: any) => {
      try {
        const page = await axios.get(`${BASE}${row.path}`, {
          timeout: timeoutMs,
          maxContentLength: 2 * 1024 * 1024,
          maxRedirects: 3,
          validateStatus: (s: any) => s >= 200 && s < 300,
          headers: { 'User-Agent': UA, Accept: 'text/html' },
        });
        if (typeof page.data !== 'string') return null;
        const parsed = parseDetail(page.data);
        if (!parsed || !parsed.hash) return null;
        // The list row's title is the release name; the detail page title is
        // site branding ("... Torrent Downloads - download free torrents!").
        return { hash: parsed.hash, name: row.name || parsed.name, tracker: 'TorrentDownloads' };
      } catch {
        return null;
      }
    }));
    return details.filter(Boolean);
  } catch (err: any) {
    onOutcome?.(err);
    return [];
  }
}

export interface TorrentDownloadsApi {
  buildQuery: any;
  parseList: any;
  parseDetail: any;
  fetchTorrentDownloads: any;
}

module.exports = { buildQuery, parseList, parseDetail, fetchTorrentDownloads } satisfies TorrentDownloadsApi;
