// Ready-made Home row sets. They resolve against the catalogue list the Home
// picker already loads, so no setup data format or API changes: picking one
// just appends rows through the same path as ticking sources by hand.
import {
  homeRowFromSource, sourceKey,
  type BrowserSource, type HomeRowDoc,
} from '@/features/setup/shared/collection-doc';
import { SUGGESTED_GROUP } from '@/features/setup/full/collections/catalog-sources';

const TRENDING = '🔥 Trending';
const NEW = '🆕 New & Latest';
const THEMES = '🎨 Themes';

export interface HomeRowPreset {
  id: string;
  label: string;
  hint: string;
  icon: string;
  categories: string[];
  // Absent means both movies and series.
  types?: ('movie' | 'series')[];
  // Name/category fragments skipped by the family-friendly set.
  excludeNamePatterns?: string[];
}

export const HOME_ROW_PRESETS: HomeRowPreset[] = [
  {
    id: 'essentials', label: 'Essentials', icon: '✨',
    hint: 'Featured, trending and the latest releases.',
    categories: [SUGGESTED_GROUP, TRENDING, NEW],
  },
  {
    id: 'movies', label: 'Movie night', icon: '🍿',
    hint: 'Featured, trending and new movies.',
    categories: [SUGGESTED_GROUP, TRENDING, NEW],
    types: ['movie'],
  },
  {
    id: 'shows', label: 'Binge shows', icon: '📺',
    hint: 'Featured, trending and new series.',
    categories: [SUGGESTED_GROUP, TRENDING, NEW],
    types: ['series'],
  },
  {
    id: 'family', label: 'Family friendly', icon: '🧸',
    hint: 'Featured and trending rows without anime, adult or horror shelves.',
    categories: [SUGGESTED_GROUP, TRENDING, NEW, THEMES],
    excludeNamePatterns: ['anime', 'adult', '18\\+', 'horror', 'gore', 'ecchi', 'hentai'],
  },
];

export function presetSources(preset: HomeRowPreset, available: BrowserSource[]): BrowserSource[] {
  if (!preset || !Array.isArray(available)) return [];
  const categories = new Set(preset.categories);
  const excluded = (preset.excludeNamePatterns ?? []).map((pattern) => new RegExp(pattern, 'i'));
  return available.filter((source) => {
    if (!categories.has(source.category)) return false;
    if (preset.types && !preset.types.includes(source.type)) return false;
    return !excluded.some((pattern) => pattern.test(`${source.name} ${source.category}`));
  });
}

// Pure: append the preset after the current Home, never reorder or drop what
// is already there, and skip rows already on Home (identity is catalogId +
// type + addonId, exactly like the picker's own toggle).
export function presetRows(preset: HomeRowPreset, available: BrowserSource[], current: HomeRowDoc[]): { rows: HomeRowDoc[]; added: number } {
  const known = new Set(current.map((row) => sourceKey(row.source)));
  const fresh = presetSources(preset, available).filter((source) => !known.has(sourceKey(source)));
  if (fresh.length === 0) return { rows: current, added: 0 };
  return {
    rows: [...current, ...fresh.map((source, index) => homeRowFromSource(source, current.length + index))],
    added: fresh.length,
  };
}
