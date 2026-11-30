import { describe, expect, it } from 'vitest';
import { withUsenetSpecials } from '@/features/setup/full/FullSetupPage';

// Nuvio built-in Usenet mode: the Specials collection must be a visible
// collection in Move In, and toggling the mode must never duplicate it.
describe('Nuvio Usenet Specials collection', () => {
  it('adds the seven-folder collection once', () => {
    const next = withUsenetSpecials([], true);
    expect(next.map((collection) => collection.id)).toEqual(['collection-lelibrary-specials']);
    expect(next[0]?.title).toBe('LeLibrary Specials');
    expect(next[0]?.folders.map((folder) => folder.title)).toEqual([
      'New Releases', 'Top Rated', 'Genres', 'By Decade', 'World Cinema', 'Family Friendly', 'Favourites',
    ]);
  });

  it('never duplicates it when the mode is toggled again', () => {
    const first = withUsenetSpecials([], true);
    expect(withUsenetSpecials(first, true)).toBe(first);
  });

  it('leaves the list alone when the mode is off', () => {
    expect(withUsenetSpecials([], false)).toEqual([]);
  });
});
