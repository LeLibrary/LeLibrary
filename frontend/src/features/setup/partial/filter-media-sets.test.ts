import { describe, expect, it } from 'vitest';
import {
  ALL_AUDIO,
  ALL_AUDIO_LANGUAGES,
  ALL_CODECS,
  ALL_HDR,
  EMPTY_MEDIA_SETS,
  mediaSetsSummary,
  mediaSummary,
  toggleAudioLanguageExclusion,
  toggleMediaItem,
} from '@/features/setup/partial/FilterMediaSets';

describe('media filter sets', () => {
  it('treats empty as all included and materializes on first toggle', () => {
    expect(toggleMediaItem([], ALL_CODECS, 'AV1')).toEqual(['HEVC', 'AVC', 'XviD']);
    expect(toggleMediaItem([], ALL_HDR, 'SDR')).toEqual(['Dolby Vision', 'HDR10+', 'HDR10', 'HDR']);
    expect(toggleMediaItem([], ALL_AUDIO, 'AAC')).toHaveLength(ALL_AUDIO.length - 1);
  });

  it('clears back to all when the set becomes full', () => {
    const missingOne = ALL_CODECS.filter((codec) => codec !== 'XviD');
    expect(toggleMediaItem(missingOne, ALL_CODECS, 'XviD')).toEqual([]);
  });

  it('adds back a removed item', () => {
    expect(toggleMediaItem(['AV1'], ALL_CODECS, 'HEVC')).toEqual(['AV1', 'HEVC']);
  });

  it('summarizes the selection', () => {
    expect(mediaSummary([], ALL_CODECS.length)).toBe('All included');
    expect(mediaSummary(['AV1', 'HEVC'], ALL_CODECS.length)).toBe('2 of 4 included');
  });

  it('keeps narrowed sets visible on the closed Advanced fold', () => {
    expect(mediaSetsSummary(EMPTY_MEDIA_SETS)).toBe('All codecs, HDR and audio');
    // A full set is no restriction even when materialized.
    expect(mediaSetsSummary({ codecs: [...ALL_CODECS], hdr: [], audio: [], excludeAudioLanguages: [] })).toBe('All codecs, HDR and audio');
    expect(mediaSetsSummary({ codecs: ['AV1', 'HEVC', 'AVC'], hdr: ['SDR', 'HDR', 'Dolby Vision', 'HDR10'], audio: [], excludeAudioLanguages: [] }))
      .toBe('Codecs 3 of 4 · HDR 4 of 5');
  });

  it('toggles excluded audio languages independently of the include sets', () => {
    expect(EMPTY_MEDIA_SETS.excludeAudioLanguages).toEqual([]);
    expect(ALL_AUDIO_LANGUAGES).toContain('Russian');
    expect(toggleAudioLanguageExclusion([], 'Russian')).toEqual(['Russian']);
    expect(toggleAudioLanguageExclusion(['Russian'], 'Russian')).toEqual([]);
    expect(toggleAudioLanguageExclusion(['Russian'], 'Spanish')).toEqual(['Russian', 'Spanish']);
    expect(mediaSetsSummary({ codecs: [], hdr: [], audio: [], excludeAudioLanguages: ['Russian'] }))
      .toBe('All codecs, HDR and audio · Exclude audio: Russian');
  });
});
