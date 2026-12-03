import { describe, expect, it } from 'vitest';
import { HOME_ROW_PRESETS, presetRows, presetSources } from './home-row-presets';
import { homeRowFromSource, sourceKey, type BrowserSource } from '@/features/setup/shared/collection-doc';

function source(id: string, category: string, type: 'movie' | 'series' = 'movie', name = id): BrowserSource {
  return { id, catalogId: id, name, type, category, addonId: '' };
}

const available: BrowserSource[] = [
  source('s1', 'Suggested', 'movie', 'Featured pick'),
  source('s2', '🔥 Trending', 'movie', 'Trending movies'),
  source('s3', '🔥 Trending', 'series', 'Trending shows'),
  source('s4', '🆕 New & Latest', 'movie', 'New movies'),
  source('s5', '🎨 Themes', 'movie', 'Anime classics'),
  source('s6', '🎨 Themes', 'movie', 'Family adventures'),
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

  it('resolves a preset against the sources the picker actually has', () => {
    const essentials = HOME_ROW_PRESETS.find((preset) => preset.id === 'essentials')!;
    expect(presetSources(essentials, available).map((row) => row.id)).toEqual(['s1', 's2', 's3', 's4']);

    const movies = HOME_ROW_PRESETS.find((preset) => preset.id === 'movies')!;
    expect(presetSources(movies, available).map((row) => row.id)).toEqual(['s1', 's2', 's4']);

    const shows = HOME_ROW_PRESETS.find((preset) => preset.id === 'shows')!;
    expect(presetSources(shows, available).map((row) => row.id)).toEqual(['s3']);
  });

  it('skips shelves named anime, adult or horror for the family preset', () => {
    const family = HOME_ROW_PRESETS.find((preset) => preset.id === 'family')!;
    expect(presetSources(family, available).map((row) => row.id)).toEqual(['s1', 's2', 's3', 's4', 's6']);
  });

  it('adds rows after the current Home and skips duplicates', () => {
    const essentials = HOME_ROW_PRESETS.find((preset) => preset.id === 'essentials')!;
    const existing = [homeRowFromSource(available[2]!, 0)];
    const result = presetRows(essentials, available, existing);
    expect(result.added).toBe(3);
    expect(result.rows.slice(0, 1).map((row) => sourceKey(row.source))).toEqual([sourceKey(available[2]!)]);
    expect(result.rows.slice(1).map((row) => sourceKey(row.source))).toEqual(['s1', 's2', 's4'].map((id) => sourceKey(available.find((row) => row.id === id)!)));
    expect(result.rows.map((row) => row.order)).toEqual([0, 1, 2, 3]);
  });

  it('reports zero added when every preset row is already on Home', () => {
    const essentials = HOME_ROW_PRESETS.find((preset) => preset.id === 'essentials')!;
    const current = presetSources(essentials, available).map((row, index) => homeRowFromSource(row, index));
    const result = presetRows(essentials, available, current);
    expect(result.added).toBe(0);
    expect(result.rows).toBe(current);
  });
});
