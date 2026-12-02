// The Pirate Bay via the public apibay proxy (no key, no account).
// Returns infohash hits; playback is resolved through the user's own debrid
// account and 302-redirected, exactly like the Knaben path.
const axios = require('axios');

const UA = 'LeLibrary/2.0 (+https://github.com/LeLibrary/LeLibrary)';
const SEARCH_URL = 'https://apibay.org/q.php';

function isHash(value: any): boolean {
  return typeof value === 'string' && /^[a-f0-9]{40}$/i.test(value.trim());
}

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

// Pure: apibay JSON -> hits. Exported for tests (no network here).
function parseHits(payload: any, limit = 30): any[] {
  if (!Array.isArray(payload)) return [];
  const out = [];
  for (const row of payload) {
    if (out.length >= limit) break;
    const hash = String(row?.info_hash || '').trim().toLowerCase();
    const name = String(row?.name || '').slice(0, 300);
    if (!isHash(hash) || !name) continue;
    // apibay answers "no results" with one all-zero row named
    // "No results returned"; it is a valid hash, so it used to ship as a stream.
    if (String(row?.id || '') === '0' || name.trim().toLowerCase() === 'no results returned') continue;
    if (/^0+$/.test(hash)) continue;
    out.push({
      hash,
      name,
      size: Number(row?.size) > 0 ? Number(row.size) : undefined,
      seeders: Number(row?.seeders) > 0 ? Number(row.seeders) : 0,
      tracker: 'The Pirate Bay',
    });
  }
  return out;
}

async function fetchPirateBay(media: any, timeoutMs = 5000, limit = 30, onOutcome?: (err: any) => void): Promise<any[]> {
  const query = buildQuery(media);
  if (!query) return [];
  try {
    const res = await axios.get(SEARCH_URL, {
      params: { q: query, cat: '0' },
      timeout: timeoutMs,
      maxContentLength: 2 * 1024 * 1024,
      validateStatus: (s: any) => s >= 200 && s < 300,
      headers: { 'User-Agent': UA, Accept: 'application/json' },
    });
    return parseHits(res.data, limit);
  } catch (err: any) {
    onOutcome?.(err);
    return [];
  }
}

export interface PirateBayApi {
  buildQuery: any;
  parseHits: any;
  fetchPirateBay: any;
}

module.exports = {
  buildQuery,
  parseHits,
  fetchPirateBay,
} satisfies PirateBayApi;
