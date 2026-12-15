// Curated Home row sets. Each preset names real catalogue ids in the order
// they should appear, instead of filtering a whole category, so the result
// reads like a designed Home rather than a dump of every shelf.
import {
  homeRowFromSource, sourceKey,
  type BrowserSource, type HomeRowDoc,
} from '@/features/setup/shared/collection-doc';

export interface HomeRowPreset {
  id: string;
  label: string;
  hint: string;
  icon: string;
  // Catalogue ids in the order they are added. Missing ids are skipped.
  catalogIds?: string[];
  // LeLibrary Special: every native library shelf, including genre shelves.
  libraryOnly?: boolean;
  orderNames?: string[];
}

export const HOME_ROW_PRESETS: HomeRowPreset[] = [
  {
    id: 'for-you', label: 'For you', icon: '💫',
    hint: 'Continue watching and up next, plus new episodes and recommendations from your history.',
    catalogIds: [
      'lelibrary-user-history-continue-movie', 'lelibrary-user-history-continue-series',
      'lelibrary-user-history-upnext-series', 'lelibrary-user-personal-newepisodes-series',
      'lelibrary-user-personal-recommended-movie', 'lelibrary-user-personal-recommended-series',
    ],
  },
  {
    id: 'lelibrary-special', label: 'LeLibrary Special', icon: '📚',
    hint: 'Every LeLibrary shelf: your library, new and top rated, 4K/HDR, family and genres.',
    libraryOnly: true,
    orderNames: [
      'My Movies', 'My Shows', 'My Anime', 'New Movies', 'New & Returning Shows',
      'Recently Added Movies', 'Recently Added Shows', 'Top Rated Movies', 'Top Rated Shows',
      '4K Movies', '4K Shows', 'HDR & Dolby Vision Movies', 'HDR & Dolby Vision Shows',
      'Short & Sweet', 'Long Watch', 'Family Movies', 'Family Shows', 'Favourites',
      'LeLibrary Collections',
    ],
  },
  {
    id: 'essentials', label: 'Essentials', icon: '✨',
    hint: 'The seven rows most people want first: trending, popular, new and top rated.',
    catalogIds: [
      'trending_movies', 'trending_series', 'tmdb_popular_movies', 'tmdb_popular_series',
      'new_latest_releases_movies', 'new_latest_airing_shows_series', 'trending_imdb_top100_movies',
    ],
  },
  {
    id: 'movies', label: 'Movie night', icon: '🍿',
    hint: 'Trending and popular films, what is in cinemas, new digital releases and two crowd-pleasers.',
    catalogIds: [
      'trending_movies', 'tmdb_popular_movies', 'now_playing_movies',
      'new_latest_digital_movies', 'new_latest_releases_movies', 'trending_imdb_top100_movies',
      'genre_action_movies', 'genre_comedy_movies',
    ],
  },
  {
    id: 'shows', label: 'Binge TV', icon: '📺',
    hint: 'Trending and popular shows, what is airing now, plus drama, comedy and thrillers.',
    catalogIds: [
      'trending_series', 'tmdb_popular_series', 'airing_today_series', 'on_the_air_series',
      'new_latest_airing_shows_series', 'genre_drama_series', 'genre_comedy_series', 'genre_thriller_series',
    ],
  },
  {
    id: 'family', label: 'Family', icon: '🧸',
    hint: 'Family and animated shelves, Christmas, nature and Disney+ for the whole household.',
    catalogIds: [
      'genre_family_movies', 'genre_family_series', 'genre_animation_movies', 'genre_animation_series',
      'themed_christmas_movies', 'themed_nature_series', 'streaming_disney_movies',
    ],
  },
  {
    id: 'anime', label: 'Anime & animation', icon: '🍥',
    hint: 'Crunchyroll plus animated shelves, including the top rated ones.',
    catalogIds: [
      'streaming_crunchyroll_movies', 'streaming_crunchyroll_series',
      'genre_animation_movies', 'genre_animation_series',
      'genre_animation_toprated_movies', 'genre_animation_toprated_series',
    ],
  },
  {
    id: 'streaming', label: 'Streaming picks', icon: '📡',
    hint: 'Netflix, Disney+, HBO Max and Prime Video, movies and shows.',
    catalogIds: [
      'streaming_netflix_movies', 'streaming_netflix_series',
      'streaming_disney_movies', 'streaming_disney_series',
      'streaming_hbo_movies', 'streaming_hbo_series',
      'streaming_prime_movies', 'streaming_prime_series',
    ],
  },
];

function dedupeKey(source: BrowserSource): string {
  return `${String(source.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '')}|${source.type}`;
}

export function presetSources(preset: HomeRowPreset, available: BrowserSource[]): BrowserSource[] {
  if (!preset || !Array.isArray(available)) return [];
  const selected: BrowserSource[] = [];
  const seen = new Set<string>();
  const add = (source: BrowserSource) => {
    const key = dedupeKey(source);
    if (!source || seen.has(key)) return;
    seen.add(key);
    selected.push(source);
  };

  if (preset.libraryOnly) {
    // Core LeLibrary shelves, not the per-genre "Your Action Movies" family:
    // those are still in the browser, but a 200-row Home is not a preset.
    const library = available.filter((source) => source.category === 'LeLibrary'
      || source.nativeCollection === true);
    const order = preset.orderNames ?? [];
    for (const name of order) {
      for (const source of library) if (source.name === name) add(source);
    }
    for (const source of library.slice().sort((a, b) => a.name.localeCompare(b.name))) add(source);
    return selected;
  }

  const ids = preset.catalogIds ?? [];
  for (const id of ids) {
    // Preset ids come from catalogdefs (`trending_movies`), while the live
    // registry serves every source as `lib-<id>`. Match both so the menu
    // counts real rows instead of treating every preset as already added.
    const match = available.find((source) => (
      source.catalogId === id || source.catalogId === `lib-${id}` || source.id === id || source.id === `lib-${id}`
    ));
    if (match) add(match);
  }
  return selected;
}

// Pure: append the preset after the current Home, never reorder or drop what
// is already there, and skip rows already on Home (identity is catalogId +
// type + addonId, exactly like the picker's own toggle). `total` is how many
// preset rows exist in this setup at all; callers use it to distinguish
// "Added" from "Unavailable".
export function presetRows(preset: HomeRowPreset, available: BrowserSource[], current: HomeRowDoc[]): { rows: HomeRowDoc[]; added: number; total: number } {
  const sources = presetSources(preset, available);
  const known = new Set(current.map((row) => sourceKey(row.source)));
  const fresh = sources.filter((source) => !known.has(sourceKey(source)));
  if (fresh.length === 0) return { rows: current, added: 0, total: sources.length };
  return {
    rows: [...current, ...fresh.map((source, index) => homeRowFromSource(source, current.length + index))],
    added: fresh.length,
    total: sources.length,
  };
}
