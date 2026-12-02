// BitTorrent DHT search via btdig.com (public, no key). Unlike trackers this
// reads the DHT index, which reaches releases smaller trackers miss. Results
// carry magnet links inline, so no detail fetch is needed.
const axios = require('axios');

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
const BASE = 'https://btdig.com';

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
function parseHits(html: any, limit = 20): any[] {
  const text = String(html || '');
  const out = [];
  const seen = new Set();
  // Each result is a `one_result` block holding a `torrent_name` title and a
  // magnet link (attributes carry inline styles, so match on the class only).
  const block = /<div class="one_result"[\s\S]*?<div class="torrent_name"[^>]*>\s*<a[^>]*>([\s\S]*?)<\/a>[\s\S]*?href="(magnet:\?xt=urn:btih:[a-fA-F0-9]{40}[^"]*)"/g;
  let match;
  while ((match = block.exec(text)) && out.length < limit) {
    const name = String(match[1] || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
    const magnet = String(match[2] || '').replace(/&amp;/g, '&');
    const hash = (magnet.match(/btih:([a-fA-F0-9]{40})/) || [])[1];
    if (!hash || !name) continue;
    const key = hash.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ hash: key, name, magnetUrl: magnet, tracker: 'BitTorrent DHT' });
  }
  return out;
}

async function fetchBitDig(media: any, timeoutMs = 8000, limit = 20, onOutcome?: (err: any) => void): Promise<any[]> {
  const query = buildQuery(media);
  if (!query) return [];
  try {
    const res = await axios.get(`${BASE}/search`, {
      params: { q: query },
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

export interface BitDigApi {
  buildQuery: any;
  parseHits: any;
  fetchBitDig: any;
}

module.exports = { buildQuery, parseHits, fetchBitDig } satisfies BitDigApi;
