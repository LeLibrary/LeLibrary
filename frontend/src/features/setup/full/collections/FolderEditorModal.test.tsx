import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { FolderEditorModal } from '@/features/setup/full/collections/FolderEditorModal';
import type { FolderDoc } from '@/features/setup/shared/collection-doc';
import type { FolderArtItem } from '@/features/setup/full/collections/curated-packs';

// The artwork section starts in the bundled gallery for a new folder and in
// Custom URL for one that already carries somebody else's images.
const ART: FolderArtItem = {
  id: 'folder-lelibrary-hub-movies',
  title: 'Movies',
  pack: 'LeLibrary Hub',
  cover: '/collection-assets/collections/covers/lelibrary-hub-movies-v3.jpg',
  hero: '/collection-assets/collections/covers/lelibrary-hub-movies-v3.jpg',
};

function folder(patch: Partial<FolderDoc> = {}): FolderDoc {
  return {
    id: 'folder-test',
    title: 'Test folder',
    tileShape: 'LANDSCAPE',
    hideTitle: false,
    coverImageUrl: '',
    heroBackdropUrl: '',
    focusGifEnabled: false,
    focusGifUrl: '',
    catalogSources: [],
    ...patch,
  };
}

function render(value: FolderDoc) {
  return renderToStaticMarkup(
    <FolderEditorModal folder={value} gifLibrary={[]} artLibrary={[ART]} onSave={() => {}} onClose={() => {}} />,
  );
}

describe('folder editor artwork', () => {
  it('offers the bundled gallery first for a new folder', () => {
    const html = render(folder());
    expect(html).toContain('Our images');
    expect(html).toContain('Custom URL');
    expect(html).toContain('Browse our artwork');
    expect(html).not.toContain('Cover artwork URL');
  });

  it('opens on Custom URL for a folder with its own images', () => {
    const html = render(folder({ coverImageUrl: 'https://example.com/cover.jpg', heroBackdropUrl: 'https://example.com/backdrop.jpg' }));
    expect(html).toContain('Cover artwork URL');
    expect(html).toContain('Hero backdrop URL');
    expect(html).not.toContain('Browse our artwork');
  });

  it('shows the bundled artwork a folder already uses', () => {
    const html = render(folder({ coverImageUrl: ART.cover, heroBackdropUrl: ART.hero }));
    expect(html).toContain('Movies');
    expect(html).toContain('LeLibrary Hub');
    expect(html).toContain('Change artwork');
  });
});
