import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  COLLECTION_PRESETS, PRESET_COVER, PRESET_GIF, appliedPresetIds, applyCollectionPreset, isPresetSupported,
} from '@/features/setup/shared/collection-presets';
import { EMPTY_LIBRARY_ROWS } from '@/features/setup/shared/library-rows';

const publicDir = path.resolve(__dirname, '../../../../public');

describe('collection presets', () => {
  it('has unique ids and titles', () => {
    const ids = COLLECTION_PRESETS.map((preset) => preset.id);
    const titles = COLLECTION_PRESETS.map((preset) => preset.title);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('ships a cover and a focus GIF for every preset', () => {
    for (const preset of COLLECTION_PRESETS) {
      for (const asset of [
        PRESET_COVER[preset.id] ?? '',
        PRESET_GIF[preset.id] ?? '',
        `/collection-assets/collections/presets/backdrops/${preset.id}.jpg`,
      ]) {
        const file = path.join(publicDir, asset.replace(/^\//, ''));
        expect(fs.existsSync(file), `${preset.id}: ${asset}`).toBe(true);
        expect(fs.statSync(file).size).toBeGreaterThan(0);
      }
    }
  });

  it('uses only TMDB source types Nuvio accepts', () => {
    const allowed = new Set(['LIST', 'COLLECTION', 'COMPANY', 'NETWORK', 'DISCOVER', 'PERSON', 'DIRECTOR']);
    const filterKeys = new Set([
      'voteAverageGte', 'voteAverageLte', 'voteCountGte', 'year',
      'withGenres', 'withoutGenres', 'releaseDateGte', 'releaseDateLte', 'withOriginalLanguage',
      'withOriginCountry', 'withKeywords', 'withoutKeywords', 'withCompanies', 'withoutCompanies',
      'withNetworks', 'watchRegion', 'withWatchProviders', 'withoutWatchProviders',
    ]);
    for (const preset of COLLECTION_PRESETS) {
      expect(preset.folders.length).toBeGreaterThan(0);
      for (const folder of preset.folders) {
        expect(folder.sources.length).toBeGreaterThan(0);
        for (const source of folder.sources) {
          expect(source.provider).toBe('tmdb');
          expect(allowed.has(String(source.tmdbSourceType))).toBe(true);
          expect(['MOVIE', 'TV']).toContain(source.mediaType);
          if (source.tmdbSourceType === 'DISCOVER') {
            expect(source.filters && Object.keys(source.filters).length).toBeGreaterThan(0);
            for (const key of Object.keys(source.filters || {})) expect(filterKeys.has(key)).toBe(true);
          } else {
            expect(typeof source.tmdbId).toBe('number');
          }
        }
      }
    }
  });

  it('applies as a normal collection doc, once', () => {
    const anime = COLLECTION_PRESETS.find((preset) => preset.id === 'anime-lovers')!;
    const next = applyCollectionPreset(anime, []);
    expect(next).toHaveLength(1);
    const collection = next[0]!;
    expect(collection.id).toBe('collection-preset-anime-lovers');
    expect(collection.title).toBe('Anime lovers');
    expect(collection.folders).toHaveLength(anime.folders.length);
    expect(collection.folders[0]!.catalogSources).toEqual([]);
    expect(collection.folders[0]!.nativeSources?.[0]?.provider).toBe('tmdb');
    expect(collection.folders[0]!.focusGifUrl).toBe(PRESET_GIF[anime.id]);
    expect(collection.folders[0]!.coverImageUrl).toBe(PRESET_COVER[anime.id]);
    expect(collection.backdropUrl).toBe(`/collection-assets/collections/presets/backdrops/${anime.id}.jpg`);
    expect(applyCollectionPreset(anime, next)).toBe(next);
    expect(EMPTY_LIBRARY_ROWS).toBeDefined();
  });

  it('recognises already applied presets so the Add button can say Added', () => {
    const anime = COLLECTION_PRESETS.find((preset) => preset.id === 'anime-lovers')!;
    const withPreset = applyCollectionPreset(anime, [{ id: 'my-collection' } as any]);
    expect([...appliedPresetIds(withPreset)]).toEqual(['anime-lovers']);
    expect(appliedPresetIds([]).size).toBe(0);
  });

  it('only claims to work on Nuvio, where native TMDB sources resolve', () => {
    expect(isPresetSupported('nuvio')).toBe(true);
    expect(isPresetSupported('stremio')).toBe(false);
  });

  it('uses the 16:9 backdrop for folder heroes and portrait tiles for portrait art', () => {
    const anime = COLLECTION_PRESETS.find((preset) => preset.id === 'anime-lovers')!;
    const folder = applyCollectionPreset(anime, [])[0]!.folders[0]!;
    expect(folder.heroBackdropUrl).toBe(`/collection-assets/collections/presets/backdrops/${anime.id}.jpg`);
    expect(folder.tileShape).toBe('PORTRAIT');
  });
});
