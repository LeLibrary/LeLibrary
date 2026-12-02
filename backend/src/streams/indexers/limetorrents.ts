// LimeTorrents search (public site, no key). The result links carry the
// infohash in the path (`/torrent/<HASH>.torrent?title=...`), so no detail
// fetch is needed. Playback resolves through the user's debrid account.
const axios = require('axios');

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
const BASE = 'https://www.limetorrents.lol';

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

// Pure: search HTML -> hits. Exported for tests (no network here).
function parseHits(html: any, limit = 30): any[] {
  const text = String(html || '');
  const out = [];
  const seen = new Set();
  // Each row's name cell pairs an itorrents mirror link (which carries the
  // infohash) with the title link.
  const row = /<div class="tt-name"><a href="https?:\/\/itorrents\.net\/torrent\/([A-Fa-f0-9]{40})\.torrent[^"]*"[^>]*><\/a><a[^>]*>([^<]*)<\/a>/g;
  let match;
  while ((match = row.exec(text)) && out.length < limit) {
    const hash = match[1].toLowerCase();
    if (seen.has(hash)) continue;
    seen.add(hash);
    const name = String(match[2] || '').trim().slice(0, 300);
    if (!name) continue;
    out.push({ hash, name, tracker: 'LimeTorrents' });
  }
  return out;
}

async function fetchLimeTorrents(media: any, timeoutMs = 8000, limit = 30, onOutcome?: (err: any) => void): Promise<any[]> {
  const query = buildQuery(media);
  if (!query) return [];
  try {
    const res = await axios.get(`${BASE}/search/all/${encodeURIComponent(query)}/seeds/1/`, {
      timeout: timeoutMs,
      maxContentLength: 4 * 1024 * 1024,
      maxRedirects: 3,
      validateStatus: (s: any) => s >= 200 && s < 300,
      headers: { 'User-Agent': UA, Accept: 'text/html' },
    });
    if (typeof res.data !== 'string') return [];
    return parseHits(res.data, limit);
  } catch (err: any) {
    onOutcome?.(err);
    return [];
  }
}

export interface LimeTorrentsApi {
  buildQuery: any;
  parseHits: any;
  fetchLimeTorrents: any;
}

module.exports = { buildQuery, parseHits, fetchLimeTorrents } satisfies LimeTorrentsApi;
