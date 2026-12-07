// TheRARBG public JSON API (no key, no account). Returns infohash hits with
// seeders and an IMDb id; playback is resolved through the user's own debrid
// account and 302-redirected, exactly like the Knaben path.
const axios = require('axios');

const UA = 'LeLibrary/2.0 (+https://github.com/LeLibrary/LeLibrary)';
const BASE = 'https://therarbg.com/get-posts';

function isHash(value: any): boolean {
  return typeof value === 'string' && /^[a-f0-9]{40}$/i.test(value.trim());
}

function buildQuery(media: any): string | null {
  const title = String(media?.title || '').trim();
  if (!title) return null;
  const isSeries = media?.type === 'series'
    && Number.isFinite(Number(media?.season)) && Number.isFinite(Number(media?.episode));
  // The search is a token match, not a phrase: every extra token widens it.
  // "12 12 12 2026 S01E02" matched anything containing "12" (issue #33), so an
  // episode query carries the title and the episode code only. Films keep the
  // year, which is what separates remakes.
  const parts = isSeries
    ? [title, `S${String(media.season).padStart(2, '0')}E${String(media.episode).padStart(2, '0')}`]
    : [title, media?.year ? String(media.year) : ''];
  return parts.filter(Boolean).join(' ');
}

// Pure: TheRARBG JSON -> hits. Exported for tests (no network here).
function parseHits(payload: any, limit = 30): any[] {
  const rows = Array.isArray(payload?.results) ? payload.results : [];
  const out = [];
  for (const row of rows) {
    if (out.length >= limit) break;
    const hash = String(row?.h || '').trim().toLowerCase();
    const name = String(row?.n || '').slice(0, 300);
    if (!isHash(hash) || !name) continue;
    out.push({
      hash,
      name,
      size: Number(row?.s) > 0 ? Number(row.s) : undefined,
      seeders: Number(row?.se) > 0 ? Number(row.se) : 0,
      tracker: 'TheRARBG',
      ...(typeof row?.i === 'string' && /^tt\d+$/.test(row.i) ? { imdbId: row.i } : {}),
    });
  }
  return out;
}

async function fetchTheRarbg(media: any, timeoutMs = 6000, limit = 30, onOutcome?: (err: any) => void): Promise<any[]> {
  const query = buildQuery(media);
  if (!query) return [];
  try {
    const term = encodeURIComponent(query).replace(/%20/g, '%20');
    const res = await axios.get(`${BASE}/keywords:${term}:format:json/`, {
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

export interface TheRarbgApi {
  buildQuery: any;
  parseHits: any;
  fetchTheRarbg: any;
}

module.exports = { buildQuery, parseHits, fetchTheRarbg } satisfies TheRarbgApi;
