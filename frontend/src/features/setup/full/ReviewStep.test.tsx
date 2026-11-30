import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { ReviewStep } from '@/features/setup/full/ReviewStep';
import type { PlatformConnection } from '@/features/setup/full/platform-login';

// The "your setup is live" modal builds links from the page address.
(globalThis as { window?: unknown }).window ??= { location: { origin: 'https://lelibrary.example' } };

function render(created: { uuid: string; installToken: string } | null, extra: { onPushConn?: (next: PlatformConnection | null) => void } = {}) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <ReviewStep
        password="secret-pass" confirmation="secret-pass" error={null}
        onPassword={() => {}} onConfirmation={() => {}} onSubmit={() => {}}
        created={created} name="TV" platform="nuvio" pushConn={null}
        collections={[]} onImportCollections={() => {}}
        {...extra}
      />
    </MemoryRouter>,
  );
}

describe('Move In after creating', () => {
  it('goes straight to the Ready page (no modal) and links to the edit page', () => {
    const html = render({ uuid: '00000000-0000-4000-8000-000000000001', installToken: 'u.s' });
    expect(html).toContain('class="review-step created-done"');
    expect(html).not.toContain('created-modal');
    expect(html).toContain('Finish');
    expect(html).toContain('href="/00000000-0000-4000-8000-000000000001"');
    expect(html).toContain('Open your setup');
    // The finished page only pushes: nothing is left unsaved by then.
    expect(html).not.toContain('Save and push to Nuvio</');
  });

  it('offers the Nuvio sign-in on the Ready page when the setup has no login yet', () => {
    // The push button cannot work without a session. The Ready page must be
    // able to collect one: it used to show a disabled button and a hint to
    // "sign in above" with no form above at all.
    const html = render(
      { uuid: '00000000-0000-4000-8000-000000000002', installToken: 'u.s' },
      { onPushConn: () => {} },
    );
    expect(html).toContain('Nuvio email');
    expect(html).toContain('Password');
    expect(html).toContain('>Connect<');
    expect(html).toContain('Sign in above to push your Home rows and collections');
  });

  it('before creating, it is the password step (the shell footer submits it)', () => {
    const html = render(null);
    expect(html).toContain('id="tier-install-form"');
    expect(html).toContain('Confirm password');
  });
});
