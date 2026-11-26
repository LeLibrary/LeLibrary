import { describe, expect, it, vi } from 'vitest';
import { episodeLabel, fetchLibraryItems, fetchLibraryStats, formatSize, searchSeed } from '@/features/setup/library/library-api';
import { apiClient } from '@/api/client';

vi.mock('@/api/client', () => ({ apiClient: { get: vi.fn(async () => ({})) } }));

describe('parked providers are excluded from library reads', () => {
  it('passes the exclusion to items and stats', async () => {
    const get = vi.mocked(apiClient.get);
    get.mockClear();
    await fetchLibraryItems('uuid-1', 'token', { view: 'matched', exclude: ['torbox'] });
    expect(get).toHaveBeenCalledWith(expect.stringContaining('exclude=torbox'), expect.anything());
    await fetchLibraryStats('uuid-1', 'token', { exclude: ['torbox', 'realdebrid'] });
    expect(get).toHaveBeenCalledWith(expect.stringContaining('exclude=torbox%2Crealdebrid'), expect.anything());
  });

  it('leaves the URLs untouched when nothing is parked', async () => {
    const get = vi.mocked(apiClient.get);
    get.mockClear();
    await fetchLibraryItems('uuid-1', 'token', { view: 'matched' });
    expect(get).toHaveBeenCalledWith(expect.not.stringContaining('exclude'), expect.anything());
    await fetchLibraryStats('uuid-1', 'token');
    expect(get).toHaveBeenCalledWith(expect.not.stringContaining('?'), expect.anything());
  });
});

describe('library page helpers', () => {
  it('starts the fix search from the parsed title, never from a bare hash', () => {
    expect(searchSeed({ guess: 'the office us', title: null })).toBe('the office us');
    expect(searchSeed({ guess: '3f9a1c0b7e2d4a6f8b9c0d1e2f3a4b5c6d7e8f90', title: null })).toBe('');
    expect(searchSeed({ guess: null, title: 'Dune: Part Two' })).toBe('Dune: Part Two');
  });

  it('labels episodes, seasons and season ranges', () => {
    expect(episodeLabel({ season: 2, episode: 7, seasonStart: null, seasonEnd: null })).toBe('S02E07');
    expect(episodeLabel({ season: 5, episode: null, seasonStart: null, seasonEnd: null })).toBe('S05');
    expect(episodeLabel({ season: 1, episode: null, seasonStart: 1, seasonEnd: 3 })).toBe('S01-S03');
    expect(episodeLabel({ season: null, episode: null, seasonStart: null, seasonEnd: null })).toBeNull();
  });

  it('formats sizes for the visitor language', () => {
    expect(formatSize(9876543210, 'en')).toBe('9.2 GB');
    expect(formatSize(0, 'en')).toBeNull();
  });
});

import { parsedEpisode } from '@/features/setup/library/library-api';

describe('season and episode from file names', () => {
  it('reads common shapes', () => {
    expect(parsedEpisode('s7-middlemen.1080.mkv')).toEqual({ season: 7, episode: null });
    expect(parsedEpisode('Show.Name.S02E05.1080p.mkv')).toEqual({ season: 2, episode: 5 });
    expect(parsedEpisode('Show Season 3 Complete')).toEqual({ season: 3, episode: null });
    expect(parsedEpisode('show.1x04.hdtv')).toEqual({ season: 1, episode: 4 });
    expect(parsedEpisode('Dune.Part.Two.2024.2160p')).toEqual({ season: null, episode: null });
    expect(parsedEpisode(null, 'Other.S10E12.mkv')).toEqual({ season: 10, episode: 12 });
  });
});
