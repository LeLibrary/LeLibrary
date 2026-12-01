import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PublishPanel } from '@/features/setup/shared/PublishPanel';

// The Jellyfin card lives outside "More players": the public plugin repository
// is the main path now (four provider plugins, each with the user's own key).
// The old LeLibrary-connected setup URL stays available for existing installs.
function render() {
  return renderToStaticMarkup(
    <PublishPanel installToken="abc.def" uuid="abc-123" tierLabel="Settle In" platform="stremio" />,
  );
}

describe('Jellyfin card', () => {
  it('offers the plugin repository and the four provider plugins', () => {
    const html = render();
    expect(html).toContain('Jellyfin');
    expect(html).toContain('https://lelibrary.github.io/LeLibrary-Jellyfin/manifest.json');
    expect(html).toContain('/abc.def/manifest.json'); // Stremio/Nuvio still get the manifest
    expect(html).toContain('LeLibrary TB');
    expect(html).toContain('12.4 or newer');
    // The old LeLibrary-connected plugin still gets the setup base URL.
    expect(html).toContain('value="/abc.def"');
  });

  it('sits directly under Add to Stremio, above More players', () => {
    const html = render();
    // The logo also appears as a React 19 image preload in the head, so the
    // card's own summary is what pins the body order.
    const jellyfin = html.indexOf('<strong>Jellyfin</strong>');
    const stremio = html.indexOf('Add to Stremio');
    const more = html.indexOf('More players');
    expect(stremio).toBeGreaterThan(-1);
    expect(jellyfin).toBeGreaterThan(stremio);
    expect(jellyfin).toBeLessThan(more);
  });

  it('says the plugin asks for the provider key of the user, not ours', () => {
    expect(render()).toMatch(/your own provider API key/i);
  });
});
