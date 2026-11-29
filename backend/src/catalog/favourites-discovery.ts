'use strict';
// Favourites for a catalogue-only setup (Nuvio built-in Usenet). The setup's
// favourite list is just TMDB ids, so it can be rendered from TMDB directly:
// no library rows, no owned files, no provider key. Metas carry plain tt: ids
// (episodes too) so Nuvio's own stream sources can answer them.
//
// The list is per setup and never leaves the server as anything but catalogue
// metadata. NNTP/indexer credentials are not involved: this module never sees
// a Usenet account.

const cache = require('../runtime/cache.ts');
const tmdb = require('../media/tmdb.ts');
const { enhanceMeta } = require('../catalog/builder.ts');
const { pLimit } = require('../library/util.ts');

const TTL = 30 * 60;
const LIMIT = 50;

function setupUuid(config: any): string | null {
  const scope = config && config.__configScope;
  return scope && scope.type === 'config' && typeof scope.uuid === 'string' ? scope.uuid : null;
}

function versionOf(items: any[]): string {
  const newest = items[0] && items[0].addedAt ? String(items[0].addedAt) : '';
  return `${items.length}:${newest}`;
}

// A tmdb: fallback keeps the id usable when TMDB has no IMDb id for a title.
// Series episode ids built for the library carry torbox:series:<id>:s:e; the
// built-in Usenet search accepts tmdb:<id>:s:e, so rewrite those.
function discoveryId(meta: any, tmdbId: number): string {
  const imdb = typeof meta.imdbId === 'string' && /^tt\d+$/.test(meta.imdbId) ? meta.imdbId : '';
  if (imdb) return imdb;
  if (meta.type === 'series' && Array.isArray(meta.videos)) {
    const base = `tmdb:${tmdbId}`;
    meta.videos = meta.videos.map((video: any) => {
      const parts = String(video.id || '').split(':');
      const season = parts[parts.length - 2];
      const episode = parts[parts.length - 1];
      return Number.isInteger(Number(season)) && Number.isInteger(Number(episode))
        ? { ...video, id: `${base}:${season}:${episode}`, imdbId: video.imdbId || undefined }
        : video;
    });
  }
  return `tmdb:${tmdbId}`;
}

async function buildDiscoveryFavourites({ config, type, lang = 'en-US', enhance = {}, posterFp = '', skip = 0 }: {
  config: any;
  type: 'movie' | 'series';
  lang?: string;
  enhance?: Record<string, unknown>;
  posterFp?: string;
  skip?: number;
}): Promise<{ metas: any[]; ready: boolean; indexed: boolean; cached: boolean }> {
  const empty = { metas: [], ready: true, indexed: true, cached: false };
  const uuid = setupUuid(config);
  if (!uuid) return empty;
  const runtime = require('../setup/runtime.ts');
  const favourites = require('../setup/favourites-store.ts');
  const pool = runtime.getSetupPool();
  if (!pool) return empty;

  let items: any[] = [];
  try {
    items = (await favourites.list(pool, uuid)).filter((item: any) => item.mediaType === type);
  } catch {
    return empty;
  }
  if (!items.length) return empty;

  const key = cache.makeKey('favdisc', 'v1', uuid, type, lang, posterFp, versionOf(items));
  const hit = await cache.get(key).catch(() => null);
  if (Array.isArray(hit)) return { metas: hit, ready: true, indexed: true, cached: true };

  const metas = (await pLimit(items, 8, async (item: any) => {
    try {
      const meta = await tmdb.getMetadata(config.tmdbApiKey, item.tmdbId, type, lang, { discovery: true });
      if (!meta) return null;
      const id = discoveryId(meta, item.tmdbId);
      const out = { ...meta, id, imdbId: meta.imdbId || undefined };
      try { await enhanceMeta(out, enhance); } catch { /* a poster failure never hides the title */ }
      return out;
    } catch {
      return null;
    }
  })).filter((meta: any) => meta && !meta.error);

  if (metas.length) await cache.set(key, metas, TTL).catch(() => {});
  const page = metas.slice(Math.max(0, skip), Math.max(0, skip) + LIMIT);
  return { metas: page, ready: true, indexed: true, cached: false };
}

export interface DiscoveryFavouritesApi {
  buildDiscoveryFavourites: typeof buildDiscoveryFavourites;
}

module.exports = { buildDiscoveryFavourites } satisfies DiscoveryFavouritesApi;
