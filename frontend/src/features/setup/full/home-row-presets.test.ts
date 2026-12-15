import { describe, expect, it } from 'vitest';
import { HOME_ROW_PRESETS, presetRows, presetSources } from './home-row-presets';
import { homeRowFromSource, sourceKey, type BrowserSource } from '@/features/setup/shared/collection-doc';

function source(catalogId: string, name: string, type: 'movie' | 'series' = 'movie', extra: Partial<BrowserSource> = {}): BrowserSource {
  return { id: catalogId, catalogId, name, type, category: 'Test', addonId: '', ...extra };
}

const available: BrowserSource[] = [
  source('trending_movies', 'Trending', 'movie'),
  source('trending_series', 'Trending', 'series'),
  source('tmdb_popular_movies', 'Popular', 'movie'),
  source('tmdb_popular_series', 'Popular', 'series'),
  source('new_latest_releases_movies', 'Latest Releases', 'movie'),
  source('new_latest_airing_shows_series', 'Airing Shows', 'series'),
  source('trending_imdb_top100_movies', 'IMDb Top 250', 'movie'),
  source('genre_action_movies', 'Action', 'movie'),
  source('streaming_netflix_movies', 'Netflix', 'movie'),
  source('genre_animation_movies', 'Animated', 'movie'),
  source('torbox-movies', 'My Movies', 'movie', { nativeLibrary: true, category: 'LeLibrary' }),
  source('torbox-series', 'My Shows', 'series', { nativeLibrary: true, category: 'LeLibrary' }),
  source('torbox-movies-top', 'Top Rated Movies', 'movie', { nativeLibrary: true, category: 'LeLibrary' }),
  source('torbox-movies-g-action', 'Your Action Movies', 'movie', { nativeLibrary: true, category: 'Your Genres' }),
  source('torbox-collections', 'LeLibrary Collections', 'movie', { nativeCollection: true, nativeLibrary: true, category: 'LeLibrary' }),
];

describe('Home row presets', () => {
  it('has unique ids and non-empty copy', () => {
    const ids = HOME_ROW_PRESETS.map((preset) => preset.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const preset of HOME_ROW_PRESETS) {
      expect(preset.label.length).toBeGreaterThan(0);
      expect(preset.hint.length).toBeGreaterThan(0);
    }
  });

  it('resolves explicit curated shelves in the order the preset names them', () => {
    const essentials = HOME_ROW_PRESETS.find((preset) => preset.id === 'essentials')!;
    expect(presetSources(essentials, available).map((row) => row.catalogId)).toEqual([
      'trending_movies', 'trending_series', 'tmdb_popular_movies', 'tmdb_popular_series',
      'new_latest_releases_movies', 'new_latest_airing_shows_series', 'trending_imdb_top100_movies',
    ]);
  });

  it('matches the live registry ids, which carry the lib- prefix', () => {
    const essentials = HOME_ROW_PRESETS.find((preset) => preset.id === 'essentials')!;
    const registry = available
      .filter((row) => row.catalogId !== 'torbox-movies' && !row.nativeLibrary)
      .map((row) => ({ ...row, catalogId: `lib-${row.catalogId}` }));
    expect(presetSources(essentials, registry).map((row) => row.catalogId)).toEqual([
      'lib-trending_movies', 'lib-trending_series', 'lib-tmdb_popular_movies', 'lib-tmdb_popular_series',
      'lib-new_latest_releases_movies', 'lib-new_latest_airing_shows_series', 'lib-trending_imdb_top100_movies',
    ]);
  });

  it('reports unavailable presets separately from already-added rows', () => {
    const essentials = HOME_ROW_PRESETS.find((preset) => preset.id === 'essentials')!;
    const none = presetRows(essentials, [], []);
    expect(none.added).toBe(0);
    expect(none.total).toBe(0);
    const all = presetSources(essentials, available).map((row, index) => homeRowFromSource(row, index));
    const added = presetRows(essentials, available, all);
    expect(added.added).toBe(0);
    expect(added.total).toBeGreaterThan(0);
  });

  it('LeLibrary Special includes the core library shelves and collections, not every genre', () => {
    const special = HOME_ROW_PRESETS.find((preset) => preset.id === 'lelibrary-special')!;
    const ids = presetSources(special, available).map((row) => row.catalogId);
    expect(ids).toContain('torbox-movies');
    expect(ids).toContain('torbox-series');
    expect(ids).toContain('torbox-movies-top');
    expect(ids).toContain('torbox-collections');
    expect(ids).not.toContain('torbox-movies-g-action');
    expect(ids).not.toContain('trending_movies');
    expect(ids[0]).toBe('torbox-movies');
  });

  it('adds rows after the current Home and skips duplicates', () => {
    const essentials = HOME_ROW_PRESETS.find((preset) => preset.id === 'essentials')!;
    const existing = [homeRowFromSource(available[1]!, 0)];
    const result = presetRows(essentials, available, existing);
    expect(result.added).toBe(6);
    expect(result.rows[0]!.source.catalogId).toBe('trending_series');
    expect(result.rows.slice(1).map((row) => row.source.catalogId)).not.toContain('trending_series');
    expect(result.rows.map((row) => row.order)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('reports zero added when every preset row is already on Home', () => {
    const essentials = HOME_ROW_PRESETS.find((preset) => preset.id === 'essentials')!;
    const current = presetSources(essentials, available).map((row, index) => homeRowFromSource(row, index));
    const result = presetRows(essentials, available, current);
    expect(result.added).toBe(0);
    expect(result.rows).toBe(current);
    expect(sourceKey(current[0]!.source)).toBeTruthy();
  });
});
