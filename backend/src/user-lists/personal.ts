'use strict';
// Personal shelves powered only by the setup's own TMDB key and what it
// already knows about the person's viewing/library:
//
// - recommended (movie or series): TMDB recommendations for the titles in
//   progress / Up Next, falling back to recently added matched library
//   titles when history has no seeds. Already watched films and caught-up
//   shows are left out, and the setup's content filters apply.
// - newepisodes (series only): shows being watched or caught up, with a
//   scheduled next episode in the next 60 days, newest air date first.
//
// Items come back as ListItems so user-lists/metas.ts turns them into plain
// tt: rows, exactly like the other personal rows. No provider credentials are
// used or logged; TMDB failures return an empty row, never an error.

import type { ListItem } from './metas.ts';

type Config = Record<string, unknown>;
type MediaType = 'movie' | 'series';

interface HistoryItemLike {
  type?: string;
  tmdb?: number | null;
  imdb?: string | null;
  title?: string;
  at?: number;
}

export interface HistoryStateLike {
  watched?: string[];
  caughtUp?: string[];
  continue?: HistoryItemLike[];
  upnext?: HistoryItemLike[];
}

export interface AiringInfo {
  name: string;
  poster: string | null;
  year: number | null;
  originalLanguage: string;
  genres: number[];
  adult: boolean;
  certification: string | null;
  isAnime: boolean;
  next: { season: number; episode: number; name: string; airDate: string | null } | null;
}

export interface PersonalDeps {
  historyFor?: (config: Config, options: { waitMs?: number }) => Promise<HistoryStateLike | null>;
  recommendations?: (apiKey: string, tmdbId: number, type: MediaType, lang: string) => Promise<Record<string, unknown>[]>;
  airingInfo?: (apiKey: string, tmdbId: number, lang: string) => Promise<AiringInfo | null>;
  librarySeeds?: (config: Config, type: MediaType, limit: number) => Promise<number[]>;
}

const SEED_COUNT = 6;
const EPISODE_SEED_COUNT = 10;
const EPISODE_HORIZON_DAYS = 60;
const MAX_ITEMS = 80;
const RECOMMENDED_TTL_S = 30 * 60;
const NEW_EPISODES_TTL_S = 15 * 60;

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function cleanConfig(config: unknown): Config {
  return asRecord(config);
}

function apiKeyOf(config: Config): string {
  return String(config['tmdbApiKey'] || '').trim();
}

function langOf(config: Config): string {
  return typeof config['lang'] === 'string' && /^[a-z]{2}(?:-[A-Z]{2})?$/.test(config['lang'])
    ? config['lang'] as string
    : 'en-US';
}

function uniqPositive(values: unknown[], limit: number): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  for (const value of values) {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= limit) break;
  }
  return out;
}

function tmdbKeyOf(value: unknown): number | null {
  const m = /^(movie|series):tmdb:(\d+)$/.exec(String(value || ''));
  if (!m) return null;
  const id = Number(m[2]);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// Seeds from the setup's watch history: in-progress titles / Up Next first,
// then caught-up shows for series (they are the best "next season" seeds).
function historySeeds(state: HistoryStateLike | null, type: MediaType): number[] {
  if (!state) return [];
  const out: unknown[] = [];
  for (const item of Array.isArray(state.continue) ? state.continue : []) {
    if (String(item?.type || '') === type) out.push(item?.tmdb);
  }
  if (type === 'series') {
    for (const item of Array.isArray(state.upnext) ? state.upnext : []) {
      if (String(item?.type || '') === 'series') out.push(item?.tmdb);
    }
    for (const key of Array.isArray(state.caughtUp) ? state.caughtUp : []) {
      const id = tmdbKeyOf(key);
      if (id) out.push(id);
    }
  }
  return uniqPositive(out, SEED_COUNT);
}

function episodeSeeds(state: HistoryStateLike | null): number[] {
  if (!state) return [];
  const out: unknown[] = [];
  for (const item of Array.isArray(state.upnext) ? state.upnext : []) {
    if (String(item?.type || '') === 'series') out.push(item?.tmdb);
  }
  for (const item of Array.isArray(state.continue) ? state.continue : []) {
    if (String(item?.type || '') === 'series') out.push(item?.tmdb);
  }
  for (const key of Array.isArray(state.caughtUp) ? state.caughtUp : []) {
    const id = tmdbKeyOf(key);
    if (id) out.push(id);
  }
  return uniqPositive(out, EPISODE_SEED_COUNT);
}

function candidateGenres(raw: Record<string, unknown>): number[] {
  if (Array.isArray(raw['genre_ids'])) return raw['genre_ids'].map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (Array.isArray(raw['genres'])) {
    return raw['genres'].map((g) => Number(asRecord(g)['id'])).filter((n) => Number.isInteger(n) && n > 0);
  }
  return [];
}

function filterExcluded(raw: {
  genres: number[];
  originalLanguage?: unknown;
  adult?: unknown;
  certification?: string | null;
  isAnime?: boolean;
}, mediaType: 'movie' | 'tv', state: { hideAnime: boolean; hideAdult: boolean; excludeCategories: string[] }): boolean {
  const contentFilters = require('../catalog/content-filters.ts');
  const isAnime = raw.isAnime === true || (String(raw.originalLanguage || '') === 'ja' && raw.genres.includes(16));
  return contentFilters.metaExcluded({
    _anime: isAnime,
    _adult: raw.adult === true,
    _cert: raw.certification || null,
    _genres: raw.genres,
  }, state, mediaType);
}

function formatAirDate(airDate: string, lang: string): string {
  const ms = Date.parse(`${airDate}T00:00:00Z`);
  if (!Number.isFinite(ms)) return '';
  try {
    return new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(ms));
  } catch {
    return airDate;
  }
}

function airingCode(season: number, episode: number): string {
  return `S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')}`;
}

function defaultLibrarySeeds(config: Config, type: MediaType, limit: number): Promise<number[]> {
  try {
    const providers = require('../providers/index.ts') as { getUserKey: (c: Config) => string };
    const store = require('../library/store.ts') as { recentMatchedTmdb: (scopeId: string, t: MediaType, n: number) => Promise<number[]> };
    const scopeId = providers.getUserKey(config);
    if (!scopeId) return Promise.resolve([]);
    return store.recentMatchedTmdb(scopeId, type, limit).catch(() => []);
  } catch {
    return Promise.resolve([]);
  }
}

async function personalRowItems(
  ctx: { now?: () => number; store?: { get: (key: string) => Promise<unknown>; set: (key: string, value: unknown, ttl: number) => Promise<unknown> } } | undefined,
  configIn: unknown,
  list: string,
  type: MediaType,
  deps: PersonalDeps = {},
): Promise<ListItem[]> {
  const config = cleanConfig(configIn);
  const apiKey = apiKeyOf(config);
  if (!apiKey) return [];
  if (type !== 'movie' && type !== 'series') return [];
  if (list !== 'recommended' && list !== 'newepisodes') return [];
  if (list === 'newepisodes' && type !== 'series') return [];
  const lang = langOf(config);
  const tmdb = require('../media/tmdb.ts') as {
    getRecommendations: (key: string, id: number, type: MediaType, lang: string) => Promise<Record<string, unknown>[]>;
    getAiringInfo: (key: string, id: number, lang: string) => Promise<AiringInfo | null>;
  };
  const reader = require('../watch-history/reader.ts') as {
    historyFor: (config: Config, options: { waitMs?: number }, readerDeps: { ctx?: unknown }) => Promise<HistoryStateLike | null>;
  };
  const historyFor = deps.historyFor || ((c: Config, options: { waitMs?: number }) => reader.historyFor(c, options, { ctx }));
  const recommendations = deps.recommendations || ((key: string, id: number, kind: MediaType, language: string) => tmdb.getRecommendations(key, id, kind, language));
  const airingInfo = deps.airingInfo || ((key: string, id: number, language: string) => tmdb.getAiringInfo(key, id, language));
  const librarySeeds = deps.librarySeeds || defaultLibrarySeeds;
  const contentFilters = require('../catalog/content-filters.ts') as {
    normalizeContentFilters: (c: unknown) => { hideAnime: boolean; hideAdult: boolean; excludeCategories: string[] };
  };
  const filterState = contentFilters.normalizeContentFilters(config);

  const history = await historyFor(config, { waitMs: 1500 }).catch(() => null);
  // Per-setup cache: TMDB recommendation/airing lookups can be several calls,
  // and two clients opening Home would otherwise repeat them. Only setups
  // with a real scope uuid cache; test contexts without a store stay uncached.
  const scope = (config as { __configScope?: { type?: string; uuid?: string } }).__configScope;
  const scopeUuid = scope && scope.type === 'config' && typeof scope.uuid === 'string' ? scope.uuid.toLowerCase() : '';
  const store = ctx && ctx.store && typeof ctx.store.get === 'function' && typeof ctx.store.set === 'function' ? ctx.store : null;
  const historyVersion = typeof (history as { version?: unknown } | null)?.version === 'string' ? String((history as { version?: string }).version) : 'none';
  let cacheKey = '';
  if (scopeUuid && store) {
    const rt = require('./runtime.ts') as { cacheKey: (...parts: string[]) => string; credentialFp: (provider: string, credential: string) => string };
    const filterKey = JSON.stringify([filterState.hideAnime, filterState.hideAdult, filterState.excludeCategories]);
    cacheKey = rt.cacheKey('personal', list, type, lang, rt.credentialFp('personal', `${scopeUuid}|${apiKey}`), historyVersion, filterKey);
    const hit = await store.get(cacheKey).catch(() => null) as { items?: unknown } | null;
    if (hit && Array.isArray(hit.items)) return hit.items as ListItem[];
  }
  const remember = async (items: ListItem[]): Promise<ListItem[]> => {
    if (cacheKey && store && items.length) {
      const ttl = list === 'recommended' ? RECOMMENDED_TTL_S : NEW_EPISODES_TTL_S;
      await store.set(cacheKey, { items }, ttl).catch(() => {});
    }
    return items;
  };

  if (list === 'recommended') {
    const seeds = historySeeds(history, type);
    if (seeds.length < SEED_COUNT) {
      const extra = await librarySeeds(config, type, SEED_COUNT - seeds.length).catch(() => []);
      for (const id of extra) {
        if (!seeds.includes(id)) seeds.push(id);
        if (seeds.length >= SEED_COUNT) break;
      }
    }
    if (!seeds.length) return remember([]);
    const seedSet = new Set(seeds);
    const watched = new Set(Array.isArray(history?.watched) ? history?.watched : []);
    const caughtUp = new Set(Array.isArray(history?.caughtUp) ? history?.caughtUp : []);
    const active = new Set<string>();
    const activeItems = [
      ...(Array.isArray(history?.continue) ? history.continue : []),
      ...(Array.isArray(history?.upnext) ? history.upnext : []),
    ];
    for (const item of activeItems) {
      if (item && Number.isInteger(Number(item.tmdb))) active.add(`${String(item.type || type)}:tmdb:${Number(item.tmdb)}`);
    }
    const lists = await Promise.all(seeds.map((id, index) => (
      recommendations(apiKey, id, type, lang).then((rows) => ({ index, rows: Array.isArray(rows) ? rows : [] })).catch(() => ({ index, rows: [] as Record<string, unknown>[] }))
    )));
    const scored = new Map<number, { item: Record<string, unknown>; score: number }>();
    for (const { index, rows } of lists) {
      for (const row of rows.slice(0, 20)) {
        const raw = asRecord(row);
        const id = Number(raw['id']);
        if (!Number.isInteger(id) || id <= 0 || seedSet.has(id)) continue;
        if (raw['adult'] === true) continue;
        const key = `${type}:tmdb:${id}`;
        if (type === 'movie' ? watched.has(key) : caughtUp.has(key)) continue;
        if (active.has(key)) continue;
        const genres = candidateGenres(raw);
        if (filterExcluded({
          genres,
          originalLanguage: raw['original_language'],
          adult: raw['adult'],
          isAnime: raw['isJapaneseAnimation'] === true,
        }, type === 'movie' ? 'movie' : 'tv', filterState)) continue;
        const title = String(raw['title'] || raw['name'] || '').trim().slice(0, 200);
        const releaseDate = String(raw['release_date'] || raw['first_air_date'] || '');
        const year = Number(releaseDate.slice(0, 4)) || null;
        if (!title) continue;
        const popularity = Number(raw['popularity']) || 0;
        const score = Math.max(1, SEED_COUNT - index) + Math.log10(popularity + 1) + (Number(raw['vote_average']) || 0) / 100;
        const previous = scored.get(id);
        if (!previous) {
          scored.set(id, {
            score,
            item: {
              type,
              title,
              tmdb: id,
              year,
              poster: typeof raw['poster_path'] === 'string' ? raw['poster_path'] : null,
            },
          });
        } else if (score > previous.score) {
          previous.score = score;
        }
      }
    }
    return remember([...scored.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_ITEMS)
      .map((entry) => entry.item as unknown as ListItem));
  }

  // New Episodes (series only).
  let seeds = episodeSeeds(history);
  if (!seeds.length) seeds = await librarySeeds(config, 'series', 8).catch(() => []);
  seeds = uniqPositive(seeds, EPISODE_SEED_COUNT);
  if (!seeds.length) return remember([]);
  const infos = await mapLimit(seeds, 4, (id) => airingInfo(apiKey, id, lang).catch(() => null));
  const now = ctx && typeof ctx.now === 'function' ? Number(ctx.now()) : Date.now();
  const todayUtc = Date.parse(`${new Date(Number.isFinite(now) ? now : Date.now()).toISOString().slice(0, 10)}T00:00:00Z`);
  const horizon = todayUtc + EPISODE_HORIZON_DAYS * 24 * 60 * 60 * 1000;
  const rows: { at: number; item: ListItem }[] = [];
  for (let index = 0; index < infos.length; index++) {
    const info = infos[index];
    if (!info || !info.next || !info.next.airDate) continue;
    const at = Date.parse(`${info.next.airDate}T00:00:00Z`);
    if (!Number.isFinite(at) || at < todayUtc - 24 * 60 * 60 * 1000 || at > horizon) continue;
    if (!info.name) continue;
    if (filterExcluded({
      genres: Array.isArray(info.genres) ? info.genres : [],
      originalLanguage: info.originalLanguage,
      adult: info.adult,
      certification: info.certification,
      isAnime: info.isAnime,
    }, 'tv', filterState)) continue;
    const dateLabel = formatAirDate(info.next.airDate, lang);
    const note = [
      `Next: ${airingCode(info.next.season, info.next.episode)}`,
      dateLabel,
      info.next.name,
    ].filter(Boolean).join(' · ').slice(0, 200);
    rows.push({
      at,
      item: {
        type: 'series',
        title: info.name,
        tmdb: seeds[index] ?? null,
        year: info.year,
        poster: info.poster,
        note,
      },
    });
  }
  rows.sort((a, b) => a.at - b.at);
  return remember(rows.slice(0, MAX_ITEMS).map((row) => row.item));
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      out[index] = await fn(items[index] as T, index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker));
  return out;
}

export interface PersonalApi {
  personalRowItems: typeof personalRowItems;
}

module.exports = { personalRowItems } satisfies PersonalApi;
