// Easynews+ and Easynews++, as configured addons.
//
// Both are Stremio addons that search Easynews and return playable HTTP links.
// Their whole configuration travels in the first path segment of the manifest
// URL: `/<encodeURIComponent(JSON.stringify(config))>/manifest.json`. We build
// that URL server-side from the sealed Easynews login, exactly like the
// Torrentio/Comet config URLs, so the credentials never enter the setup config,
// a response or a cache key.
//
// Payloads and defaults mirror AIOStreams' presets (its Easynews integration
// uses the same two addons):
//   Easynews+   sort by size, then relevance, then date (their default).
//   Easynews++  strict title matching on (their recommendation), quality first.
// The original Easynews addon is not offered: it is closed source and its
// public instance answers 504, so nothing about it could be verified.
const PLUS_HOST = 'https://b89262c192b0-stremio-easynews-addon.baby-beamup.club';
// Public Easynews++ instance (the same "for the weebs" host family as Meteor).
const PLUS_PLUS_HOST = 'https://easynewsppfortheweebs.midnightignite.me';

export interface EasynewsApi {
  EASYNEWS_PLUS_HOST: string;
  EASYNEWS_PLUS_PLUS_HOST: string;
  easynewsCredentials: (config: any) => { username: string; password: string } | null;
  easynewsPlusConfig: (config: any) => Record<string, any> | null;
  easynewsPlusPlusConfig: (config: any) => Record<string, any> | null;
  easynewsPlusUrl: (config: any) => string | null;
  easynewsPlusPlusUrl: (config: any) => string | null;
  easynewsUrls: (config: any) => { easynewsplus: string | null; easynewspp: string | null };
  hasEasynewsSource: (config: any) => boolean;
}

function text(value: unknown): string {
  return String(value == null ? '' : value).trim();
}

// The sealed keys reach the engine config as easynewsUser / easynewsPass
// (setup/config-store.ts merges keys over config).
function easynewsCredentials(config: any): { username: string; password: string } | null {
  const username = text(config?.easynewsUser);
  const password = text(config?.easynewsPass);
  if (!username || !password) return null;
  return { username, password };
}

function easynewsPlusConfig(config: any): Record<string, any> | null {
  const creds = easynewsCredentials(config);
  if (!creds) return null;
  return {
    username: creds.username,
    password: creds.password,
    sort1: 'Size',
    sort1Direction: 'Descending',
    sort2: 'Relevance',
    sort2Direction: 'Descending',
    sort3: 'Date & Time',
    sort3Direction: 'Descending',
  };
}

function easynewsPlusPlusConfig(config: any): Record<string, any> | null {
  const creds = easynewsCredentials(config);
  if (!creds) return null;
  return {
    uiLanguage: 'eng',
    username: creds.username,
    password: creds.password,
    // Strict title matching is the addon's own recommended setting and is what
    // keeps its loose search from answering unrelated releases.
    strictTitleMatching: 'on',
    // The addon builds its /resolve/ links from this origin.
    baseUrl: PLUS_PLUS_HOST,
    preferredLanguage: '',
    sortingPreference: 'quality_first',
    showQualities: '4k,1080p,720p,480p',
    maxResultsPerQuality: '',
    maxFileSize: '',
  };
}

function manifestUrl(host: string, payload: Record<string, any> | null): string | null {
  if (!payload) return null;
  return `${host}/${encodeURIComponent(JSON.stringify(payload))}/manifest.json`;
}

function easynewsPlusUrl(config: any): string | null {
  return manifestUrl(PLUS_HOST, easynewsPlusConfig(config));
}

function easynewsPlusPlusUrl(config: any): string | null {
  return manifestUrl(PLUS_PLUS_HOST, easynewsPlusPlusConfig(config));
}

function easynewsUrls(config: any): { easynewsplus: string | null; easynewspp: string | null } {
  return { easynewsplus: easynewsPlusUrl(config), easynewspp: easynewsPlusPlusUrl(config) };
}

// Pure. A setup plays through Easynews when one of its sources is enabled and
// the login is stored: that is what lets a setup with no debrid provider still
// serve discovery streams (and TMDB metadata, see catalog/metadata-gate.ts).
const EASYNEWS_SOURCE_IDS = ['easynewsplus', 'easynewspp'];
function hasEasynewsSource(config: any): boolean {
  const sources = Array.isArray(config?.streamAddons) ? config.streamAddons.map((id: unknown) => String(id)) : [];
  if (!sources.some((id: string) => EASYNEWS_SOURCE_IDS.includes(id))) return false;
  return easynewsCredentials(config) !== null;
}

module.exports = {
  EASYNEWS_PLUS_HOST: PLUS_HOST,
  EASYNEWS_PLUS_PLUS_HOST: PLUS_PLUS_HOST,
  easynewsCredentials,
  easynewsPlusConfig,
  easynewsPlusPlusConfig,
  easynewsPlusUrl,
  easynewsPlusPlusUrl,
  easynewsUrls,
  hasEasynewsSource,
} satisfies EasynewsApi;
