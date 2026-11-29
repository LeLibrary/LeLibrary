import { Suspense, lazy } from 'react';

// Favourites lives in its own chunk (a library browser with pairing UI). It is
// behind a closed accordion on every setup page, so loading it with the page
// cost ~130KB on first paint for something most people never open. The wrapper
// keeps the lazy boundary in one place for Full, Settle In and Quick Look.
const Inner = lazy(async () => {
  const mod = await import('@/features/setup/shared/FavouritesSection');
  return { default: mod.FavouritesSection };
});

export function LazyFavouritesSection(props: { uuid: string | null; editToken: string | null; locked?: boolean }) {
  return (
    <Suspense fallback={<div className="setup-hint">Loading favourites…</div>}>
      <Inner {...props} />
    </Suspense>
  );
}
