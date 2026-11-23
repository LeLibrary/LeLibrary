import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup as renderStatic } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ProviderKeys } from '@/features/setup/shared/sections';
import { DestinationStep } from '@/features/setup/full/DestinationStep';

// The key cards read the server's feature flags through React Query.
const renderToStaticMarkup = (node: React.ReactElement) =>
  renderStatic(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>);

// A service tile that holds a key must read as added. It used to render off
// even with an imported or saved key present.
describe('service tiles', () => {
  it('reads as added when the service holds a key', () => {
    const html = renderToStaticMarkup(
      <ProviderKeys values={{ torboxApiKey: 'tb-imported' }} onChange={() => {}} />,
    );
    expect(html).toMatch(/data-service="torbox"[^>]*data-status="added"/);
    expect(html).toContain('>Added<');
  });

  it('shows every service and keeps each tile clickable when nothing is added', () => {
    const html = renderToStaticMarkup(<ProviderKeys values={{}} onChange={() => {}} />);
    for (const provider of ['TorBox', 'Real-Debrid', 'AllDebrid', 'Premiumize', 'AltMount', 'NZBDav', 'StremThru Newz']) {
      expect(html).toContain(`aria-label="${provider}"`);
    }
    expect(html).not.toMatch(/disabled=""/);
  });
});

// An existing connection is not something to sign in for again: say it is
// already saved and keep the login form behind an explicit choice.
describe('destination step with a saved connection', () => {
  type SavedAccount = NonNullable<Parameters<typeof DestinationStep>[0]['savedAccount']>;
  const step = (savedAccount: SavedAccount | null) =>
    renderToStaticMarkup(
      <DestinationStep
        platform="nuvio" onPlatform={() => {}} connection={null} onConnection={() => {}}
        savedAccount={savedAccount}
      />,
    );

  it('shows the saved account instead of a login form', () => {
    const html = step({
      user: 'me@example.com',
      profiles: [{ profile_index: 1, name: 'Lewis', uses_primary_addons: true }],
      selected: 1,
    });
    expect(html).toContain('Connected');
    expect(html).toContain('me@example.com');
    expect(html).toContain('Already saved on this server');
    expect(html).toContain('Change account');
    expect(html).not.toContain('Nuvio email');
  });

  it('offers a profile picker when the account has more than one', () => {
    const html = step({
      user: 'me@example.com',
      profiles: [
        { profile_index: 1, name: 'Lewis', uses_primary_addons: true },
        { profile_index: 2, name: 'Main2', uses_primary_addons: false },
      ],
      selected: 2,
    });
    expect(html).toContain('Nuvio profile');
    expect(html).toContain('Main2');
  });

  it('still asks for a login when nothing is saved', () => {
    const html = step(null);
    expect(html).toContain('Nuvio email');
    expect(html).not.toContain('Already saved on this server');
  });
});

describe('sign in or create an account', () => {
  it('offers both, signing in first', () => {
    const html = renderToStaticMarkup(
      <DestinationStep platform="nuvio" onPlatform={() => {}} connection={null} onConnection={() => {}} profileName="Living room" />,
    );
    expect(html).toContain('Have a Nuvio account?');
    expect(html).toMatch(/aria-pressed="true"[^>]*>Sign in</);
    expect(html).toContain('>Create one<');
    expect(html).toContain('>Connect<');
  });
});
