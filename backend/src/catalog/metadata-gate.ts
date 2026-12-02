// One decision for the catalogue/meta/collections guards: is this setup able
// to serve TMDB rows at all?
//
// A debrid provider is only needed for library rows. Nuvio's built-in Usenet
// mode is catalogue-and-metadata only (Nuvio's own Usenet source answers
// streams on the device), so a setup in that mode has no provider by design
// and still must get TMDB rows. Reported 2026-12-02: a usenet setup with a
// valid TMDB key returned nothing because the guard demanded a provider.
//
// `customStreams` is enough for meta on its own: a mapping-only install has no
// provider and still needs its title pages.
export interface MetadataGateInput {
  config?: Record<string, any> | null;
  activeProviders?: number;
  customStreams?: boolean;
}

export interface MetadataGateApi {
  hasMetadata: (input: MetadataGateInput) => boolean;
}

// Sources that play without a debrid provider: Easynews streams come straight
// from the user's Usenet subscription, so those setups still need catalogues
// and title pages even though they own nothing in a debrid cloud.
const NON_DEBRID_SOURCES = new Set(['easynewsplus', 'easynewspp']);

function hasMetadata({ config, activeProviders = 0, customStreams = false }: MetadataGateInput): boolean {
  if (!config || !config.tmdbApiKey) return false;
  if (config.nuvioUsenet === true) return true;
  if (activeProviders > 0 || customStreams) return true;
  const sources = Array.isArray(config.streamAddons) ? config.streamAddons : [];
  return sources.some((id: unknown) => NON_DEBRID_SOURCES.has(String(id)));
}

module.exports = { hasMetadata } satisfies MetadataGateApi;
