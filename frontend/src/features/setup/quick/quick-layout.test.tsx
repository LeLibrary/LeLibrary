import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { QuickSetupPage, QUICK_SECTION_IDS, quickCreateConfig } from '@/features/setup/quick/QuickSetupPage';
import { BADGE_PACKS } from '@/features/setup/shared/BadgePackPicker';
import { EMPTY_POSTERS, PosterPreview } from '@/features/setup/shared/PostersSection';
import { EMPTY_FORMATTING } from '@/features/setup/shared/FormattingSection';
import { EMPTY_QUICK_EXTRAS } from '@/features/setup/full/MetadataExtras';
import { EMPTY_LIBRARY_ROWS } from '@/features/setup/shared/library-rows';
import { DEFAULT_BADGE_PACK } from '@/features/setup/shared/BadgePackPicker';

function render() {
  return renderToStaticMarkup(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>
        <QuickSetupPage />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('quick look reference layout', () => {
  it('renders the shell: top bar, step tabs, titled steps, sidebar, footer', () => {
    const html = render();
    // Top bar: back to the setup types, the name placeholder, Step N of M.
    expect(html).toContain('class="ts-top"');
    expect(html).toContain('New setup');
    expect(html).toContain('<span>Quick Look</span> · Step 1 of 5');
    expect(html).toContain('aria-label="All setup types"');
    expect(html).not.toContain('Open full editor');
    // Step tabs (scroll mode) with one stop per step; no hero, no numerals.
    expect(html).toContain('qs-progress');
    expect(html).not.toContain('setup-rail');
    expect(html.match(/class="qs-rail-step( |")/g)?.length ?? 0).toBe(5);
    expect(html).not.toContain('qs-hero');
    expect(html).not.toContain('flow-num');
    expect(html).toContain('aria-label="About this page"');
    // Footer: Continue to the next section; the sidebar has no Home layout.
    expect(html).toContain('class="ts-foot"');
    expect(html).toContain('Step 2: Artwork');
    expect(html).toContain('ts-foot-next');
    expect(html).not.toContain('Arrange home');
    expect(html).toContain('Setup completion');
    expect(html).toContain('>Draft<');
    // Lists moved out of Quick Look entirely.
    expect(html).not.toContain('MDBList API key');
    expect(html).not.toContain('section-lists');
    // Every section id present, in contract order
    let cursor = -1;
    for (const id of QUICK_SECTION_IDS) {
      const at = html.indexOf(`id="section-${id}"`);
      expect(at).toBeGreaterThan(cursor);
      cursor = at;
    }
    // Poster preview (inline in the Posters step since v6): TMDB is the default
    // provider but the key is required, so the preview waits for it instead of
    // showing art the setup cannot load yet.
    expect(html).toContain('TMDB default preview');
    expect(html).toContain('Add your TMDB key above to see TMDB posters.');
    expect(html).toContain('poster-pair-empty');
    expect(html).toContain('poster-stage');
    // The old preview panel and dock are gone: the sidebar's Open preview opens the full Preview.
    expect(html).not.toContain('qs-aside');
    expect(html).not.toContain('qs-panel');
    expect(html).not.toContain('qs-dock');
    expect(html).toContain('class="ts-live-btn"');
    // The password form is submitted by the footer's finish button.
    expect(html).toContain('id="tier-install-form"');
  });

  it('keeps posters on the real dropdown; badge packs and stream styles are cards', () => {
    const html = render();
    expect(html).toContain('<option value="betterposter"');
    expect(html).not.toContain('qs-poster');
    expect(html.match(/class="qs-chip( |")/g)?.length ?? 0).toBe(BADGE_PACKS.filter((pack) => !pack.id.startsWith('fr-')).length + 1);
    expect(html).toContain('>FR-Badges</button>');
    expect(html.indexOf('>LeLibrary Premium</button>')).toBeLessThan(html.indexOf('>FR-Badges</button>'));
    expect(html).toContain('aria-label="Stream display style"');
    expect(html).toMatch(/aria-checked="true" class="qs-stream is-selected"/);
    expect(html).toContain('more styles');
  });

  it('offers TVDB as optional and TMDB as required', () => {
    const html = render();
    // The shared key cards: TMDB is a card like the rest (closed, with a
    // switch) marked Required; TVDB and OMDb are optional (OMDb has no logo:
    // a monogram tile).
    expect(html).toContain('aria-label="Use TVDB"');
    expect(html).toContain('aria-label="Use OMDb"');
    expect(html).toContain('class="pc-mono"');
    expect(html).toContain('aria-label="Use TMDB"');
    expect(html).toContain('provider-card is-required');
    expect(html).toContain('pc-pill is-warn');
    // The old metadata layout is gone.
    expect(html).not.toContain('qs-key');
    expect(html).not.toContain('qs-meta-optional');
  });

  it('never marks an individual debrid provider as required', () => {
    const html = render();
    // One of them is needed, not each of them: no asterisk on any provider key.
    expect(html).not.toMatch(/TorBox API key<span class="req"/);
    expect(html).not.toMatch(/Real-Debrid API key<span class="req"/);
  });

  it('shows a tile per service and keeps each key form in its modal', () => {
    const html = render();
    // Debrid services and the two Usenet servers each get a tile.
    for (const service of ['torbox', 'realdebrid', 'alldebrid', 'premiumize', 'debridlink', 'offcloud', 'nuvio-usenet', 'altmount', 'nzbdav', 'stremthru']) {
      expect(html).toContain(`data-service="${service}"`);
    }
    // Key inputs live in the modal, so nothing is prefilled on the page.
    expect(html).not.toContain('tb-xxxxxxxxxxxxxxxxxxxxxxxx');
    expect(html).not.toContain('app-modal');
  });

  it('round-trips the draft through session storage', async () => {
    const store: Record<string, string> = {};
    (globalThis as any).sessionStorage = {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => { store[key] = value; },
      removeItem: (key: string) => { delete store[key]; },
    };
    try {
      const draft = await import('@/features/setup/quick/quick-draft');
      expect(draft.loadQuickDraft()).toBe(null);
      draft.saveQuickDraft({
        name: 'Living room',
        keys: { torboxApiKey: 'tb-kept-across-refresh' },
        formatting: { preset: 'cinema', nameTemplate: '', descTemplate: '' },
        posters: { provider: 'erdb', customTemplate: '' },
        badgePack: { pack: 'nard-full', url: '' },
      });
      const restored = draft.loadQuickDraft();
      expect(restored?.name).toBe('Living room');
      expect(restored?.keys).toEqual({ torboxApiKey: 'tb-kept-across-refresh' });
      expect(restored?.formatting.preset).toBe('cinema');
      expect(restored?.posters.provider).toBe('erdb');
      expect(restored?.badgePack.pack).toBe('nard-full');
      draft.clearQuickDraft();
      expect(draft.loadQuickDraft()).toBe(null);
    } finally {
      delete (globalThis as any).sessionStorage;
    }
  });

  it('keeps advanced content collapsed by default', () => {
    const html = render();
    // Row names and library options are summary cards that start closed:
    // their chips show the current choices, the fields stay hidden.
    expect(html).toContain('Library options');
    expect(html).not.toContain('lr-card is-open');
    expect(html).not.toContain('Hide anime');
    expect(html).toContain('Anime shown');
    expect(html).toContain('Badge packs');
    // Badges preview inside the stream preview, not their own box.
    expect(html).not.toContain('badge-card');
  });

  it('offers the poster providers without Pictorium', () => {
    const html = render();
    expect(html).not.toContain('Pictorium');
    expect(html).toContain('Custom template');
  });

  it('shows poster skeletons with no names while artwork loads', () => {
    // BetterPosters resolves per title with the TMDB key, so the key is part of
    // this case: without it the provider is withheld (posters-gating.test.tsx).
    const html = renderToStaticMarkup(
      <PosterPreview provider="betterposter" keys={{ tmdbApiKey: 'a-key' }} draft={EMPTY_POSTERS} />,
    );
    expect(html).toContain('poster-skeleton');
    expect(html).toContain('poster-pair');
    expect(html).not.toContain('<figcaption>');
  });

  it('ships the existing badge packs with the local one default', () => {
    expect(BADGE_PACKS.filter((p) => !p.id.startsWith('fr-')).map((p) => p.id)).toEqual([
      'lelibrary-premium', 'nard-full', 'nard-slim', 'better-colored',
      'better-mono', 'elite', 'minimal-white', 'minimal-mixed', 'custom',
    ]);
  });
});


describe('Quick Look Use Main Metadata', () => {
  const base = {
    keys: {},
    formatting: EMPTY_FORMATTING,
    posters: EMPTY_POSTERS,
    badgePack: { pack: DEFAULT_BADGE_PACK, url: '' },
    extras: EMPTY_QUICK_EXTRAS,
    libraryRows: EMPTY_LIBRARY_ROWS,
  };

  it('keeps the isolated torbox ids when the switch is off', () => {
    const config = quickCreateConfig(base);
    expect(config.libraryIdMode).toBeUndefined();
  });

  it('writes the main-metadata id mode when the switch is on', () => {
    const config = quickCreateConfig({ ...base, extras: { ...EMPTY_QUICK_EXTRAS, mainMetadata: true } });
    expect(config.libraryIdMode).toBe('tt');
  });

  it('writes a catalogue-only config for Nuvio Builtin Usenet', () => {
    const config = quickCreateConfig({ ...base, extras: { ...EMPTY_QUICK_EXTRAS, nuvioUsenet: true } });
    expect(config.nuvioUsenet).toBe(true);
    expect(config.libraryIdMode).toBe('tt');
    expect(config.streamNotices).toBe('off');
    expect(config.libraryCatalogs).toContain('new_latest_releases_movies');
    const collections = config.collections as { id: string; folders: { title: string }[] }[];
    expect(collections[0]?.id).toBe('collection-lelibrary-specials');
    expect(collections[0]?.folders.map((folder) => folder.title)).toEqual([
      'New Releases', 'Top Rated', 'Genres', 'By Decade', 'World Cinema', 'Family Friendly', 'Favourites',
    ]);
  });
});
