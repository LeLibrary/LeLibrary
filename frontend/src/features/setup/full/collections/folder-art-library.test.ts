import { describe, expect, it } from 'vitest';
import { folderArtLibrary, type CuratedPack } from '@/features/setup/full/collections/curated-packs';

// The folder editor's "Our images" tab is built from the same Quick Packs
// payload the studio already has, plus the bundled Hub covers. Duplicate art
// (the same cover on two folders) appears once.
describe('folder artwork library', () => {
  it('adds pack folders once per cover and falls back to the cover as hero', () => {
    const packs = [{
      title: 'Pack A',
      folders: [
        { id: 'folder-one', title: 'One', coverImageUrl: '/art/folder/one.jpg', heroBackdropUrl: '/art/hero/one.jpg' },
        { id: 'folder-two', title: 'Two', coverImageUrl: '/art/folder/one.jpg', heroBackdropUrl: '' },
      ],
    }] as unknown as CuratedPack[];
    const library = folderArtLibrary(packs);
    const one = library.find((item) => item.id === 'folder-one');
    expect(one).toEqual({ id: 'folder-one', title: 'One', pack: 'Pack A', cover: '/art/folder/one.jpg', hero: '/art/hero/one.jpg' });
    expect(library.filter((item) => item.cover === '/art/folder/one.jpg')).toHaveLength(1);
  });

  it('includes the bundled Hub artwork even before packs load', () => {
    const library = folderArtLibrary([]);
    expect(library.length).toBeGreaterThanOrEqual(14);
    expect(library[0]?.pack).toBe('LeLibrary Hub');
    expect(library.some((item) => item.cover.includes('/collection-assets/collections/covers/'))).toBe(true);
  });
});
