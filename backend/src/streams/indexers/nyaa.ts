// Nyaa public RSS (no key, no account). Anime-first but works for anything
// the tracker carries. Returns infohash hits; playback is resolved through
// the user's own debrid account and 302-redirected, exactly like Knaben.
const axios = require('axios');
const { XMLParser } = require('fast-xml-parser');

const UA = 'LeLibrary/2.0 (+https://github.com/LeLibrary/LeLibrary)';
const RSS_URL = 'https://nyaa.si/?page=rss';

// Entities are never expanded and values stay strings (same posture as the
// WebDAV listing parser).
const parser = new XMLParser({
  processEntities: false,
  htmlEntities: false,
  removeNSPrefix: true,
  ignoreAttributes: false,
  parseTagValue: false,
  trimValues: true,
  isArray: (name: string) => name === 'item',
});

function isHash(value: any): boolean {
  return typeof value === 'string' && /^[a-f0-9]{40}$/i.test(value.trim());
}

// Nyaa sizes look like "1.4 GiB". Unknown units or shapes -> undefined.
function parseSize(value: any): number | undefined {
  const match = /^\s*([\d.]+)\s*([KMGT]?i?B)\s*$/i.exec(String(value || ''));
  if (!match) return undefined;
  const num = Number(match[1]);
  if (!Number.isFinite(num) || num < 0) return undefined;
  const unit = match[2].toUpperCase();
  const mult: Record<string, number> = { B: 1, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12, KIB: 1024, MIB: 1048576, GIB: 1073741824, TIB: 1099511627776 };
  return Math.round(num * (mult[unit] || 1));
}

function buildQuery(media: any): string | null {
  const title = String(media?.title || '').trim();
  if (!title) return null;
  const parts = [title];
  if (media?.type === 'series' && Number.isFinite(Number(media?.season)) && Number.isFinite(Number(media?.episode))) {
    parts.push(`S${String(media.season).padStart(2, '0')}E${String(media.episode).padStart(2, '0')}`);
  }
  return parts.join(' ');
}

// Pure: RSS XML -> hits. Exported for tests (no network here).
function parseRss(xml: any, limit = 30): any[] {
  let doc: any;
  try { doc = parser.parse(String(xml || '')); } catch { return []; }
  const items = doc?.rss?.channel?.item;
  if (!Array.isArray(items)) return [];
  const out = [];
  for (const item of items) {
    if (out.length >= limit) break;
    const hash = String(item?.infoHash || '').trim().toLowerCase();
    const name = String(item?.title || '').slice(0, 300);
    if (!isHash(hash) || !name) continue;
    out.push({
      hash,
      name,
      size: parseSize(item?.size),
      seeders: Number(item?.seeders) > 0 ? Number(item.seeders) : 0,
      tracker: 'Nyaa',
    });
  }
  return out;
}

async function fetchNyaa(media: any, timeoutMs = 8000, limit = 30, onOutcome?: (err: any) => void): Promise<any[]> {
  const query = buildQuery(media);
  if (!query) return [];
  try {
    const res = await axios.get(RSS_URL, {
      params: { q: query, c: '0_0', f: '0' },
      timeout: timeoutMs,
      maxContentLength: 2 * 1024 * 1024,
      validateStatus: (s: any) => s >= 200 && s < 300,
      headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/xml' },
    });
    if (typeof res.data !== 'string') return [];
    return parseRss(res.data, limit);
  } catch (err: any) {
    onOutcome?.(err);
    return [];
  }
}

export interface NyaaApi {
  buildQuery: any;
  parseSize: any;
  parseRss: any;
  fetchNyaa: any;
}

module.exports = {
  buildQuery,
  parseSize,
  parseRss,
  fetchNyaa,
} satisfies NyaaApi;
