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

const { hasEasynewsSource } = require('../streams/easynews.ts') as {
  hasEasynewsSource: (config: any) => boolean;
};

function hasMetadata({ config, activeProviders = 0, customStreams = false }: MetadataGateInput): boolean {
  if (!config || !config.tmdbApiKey) return false;
  if (config.nuvioUsenet === true) return true;
  if (activeProviders > 0 || customStreams) return true;
  // The stream gate and the metadata gate must agree: a source toggled on
  // without a saved login cannot play a thing, so it opens no catalogue rows.
  return hasEasynewsSource(config);
}

module.exports = { hasMetadata } satisfies MetadataGateApi;
