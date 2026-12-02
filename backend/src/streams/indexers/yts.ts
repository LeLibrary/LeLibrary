// YTS public API (movies only, no key, no account).
// Returns infohash hits; playback is resolved through the user's own debrid
// account and 302-redirected, exactly like the Knaben path.
const axios = require('axios');

const UA = 'LeLibrary/2.0 (+https://github.com/LeLibrary/LeLibrary)';
const API_BASE = 'https://yts.am/api/v2';

function isHash(value: any): boolean {
  return typeof value === 'string' && /^[a-f0-9]{40}$/i.test(value.trim());
}

// Pure: one YTS movie -> hits. Exported for tests (no network here).
function movieHits(movie: any, limit = 30): any[] {
  const out = [];
  const title = String(movie?.title_english || movie?.title || '').trim();
  const year = movie?.year ? ` (${movie.year})` : '';
  for (const t of (Array.isArray(movie?.torrents) ? movie.torrents : []).slice(0, limit)) {
    const hash = String(t?.hash || '').trim().toLowerCase();
    if (!isHash(hash)) continue;
    const quality = String(t?.quality || '').trim();
    const name = `${title}${year}${quality ? ` [${quality}]` : ''}`.slice(0, 300);
    if (!name.trim()) continue;
    out.push({
      hash,
      name,
      size: Number(t?.size_bytes) > 0 ? Number(t.size_bytes) : undefined,
      seeders: Number(t?.seeds) > 0 ? Number(t.seeds) : 0,
      tracker: 'YTS',
    });
    if (out.length >= limit) break;
  }
  return out;
}

// Pure: list_movies payload -> hits, preferring the exact IMDb match when the
// caller knows it. Exported for tests (no network here).
function parseMovies(payload: any, imdbId?: string, limit = 30): any[] {
  const movies = Array.isArray(payload?.data?.movies) ? payload.data.movies : [];
  if (!movies.length) return [];
  const wanted = String(imdbId || '').trim().toLowerCase();
  const ordered = wanted
    ? [...movies].sort((a, b) => (String(b?.imdb_code || '').toLowerCase() === wanted ? 1 : 0) - (String(a?.imdb_code || '').toLowerCase() === wanted ? 1 : 0))
    : movies;
  const out = [];
  for (const movie of ordered) {
    for (const hit of movieHits(movie, limit - out.length)) out.push(hit);
    if (out.length >= limit) break;
  }
  return out;
}

async function fetchYts(media: any, timeoutMs = 8000, limit = 30, onOutcome?: (err: any) => void): Promise<any[]> {
  if (String(media?.type || '') !== 'movie') return [];
  const title = String(media?.title || '').trim();
  if (!title) return [];
  try {
    const res = await axios.get(`${API_BASE}/list_movies.json`, {
      params: { query_term: media?.imdbId || title, limit: 10, sort_by: 'like_count', order_by: 'desc', with_rt_ratings: false },
      timeout: timeoutMs,
      maxContentLength: 2 * 1024 * 1024,
      validateStatus: (s: any) => s >= 200 && s < 300,
      headers: { 'User-Agent': UA, Accept: 'application/json' },
    });
    return parseMovies(res.data, media?.imdbId, limit);
  } catch (err: any) {
    onOutcome?.(err);
    return [];
  }
}

export interface YtsApi {
  movieHits: any;
  parseMovies: any;
  fetchYts: any;
}

module.exports = {
  movieHits,
  parseMovies,
  fetchYts,
} satisfies YtsApi;
