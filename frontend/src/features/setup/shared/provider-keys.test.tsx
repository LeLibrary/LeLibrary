import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup as renderStatic } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ProviderKeys } from '@/features/setup/shared/sections';

// The tiles read the server's feature flags through React Query.
const renderToStaticMarkup = (node: React.ReactElement) =>
  renderStatic(<QueryClientProvider client={new QueryClient()}>{node}</QueryClientProvider>);

// Services are tiles now: clicking one opens its modal. A configured service
// must read as added, and a tile is always clickable.
describe('ProviderKeys services', () => {
  it('shows every service as a clickable tile', () => {
    const html = renderToStaticMarkup(<ProviderKeys values={{}} onChange={() => {}} />);
    for (const service of ['torbox', 'realdebrid', 'alldebrid', 'premiumize', 'debridlink', 'offcloud', 'nuvio-usenet', 'altmount', 'nzbdav', 'stremthru']) {
      expect(html).toContain(`data-service="${service}"`);
    }
    expect(html).toContain('data-status="off"');
    expect(html).not.toMatch(/disabled=""/);
  });

  it('reads a service with a key as added', () => {
    const html = renderToStaticMarkup(
      <ProviderKeys values={{ torboxApiKey: 'synthetic' }} onChange={() => {}} />,
    );
    expect(html).toMatch(/data-service="torbox"[^>]*data-status="added"/);
    expect(html).toContain('>Added<');
  });
});
