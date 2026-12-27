// ── External stream addons (Trending/Popular only) ─────────────────
// Aggregates streams from other Stremio stream addons for `tt:` (IMDb) ids,
// mirroring how AIOStreams fetches from configured addons server-side.
//
// IMPORTANT: isolation: this module is ONLY ever called for `tt:` ids (the
// Trending/Popular discovery rows). Library rows (My Movies / My Series /
// LeLibrary Collections) use `torbox:*` ids and never reach this code, so the
// external addons can never interfere with owned-content streams.
//
// Each addon's configured manifest URL is rebuilt on every request from the
// user's own debrid keys already present in their config token (nothing extra
// is stored, keeping the ~2KB token limit). Only the addon id list
// (config.streamAddons, e.g. ["torrentio","comet"]) is stored.

const axios = require('axios');
const streamCache = require('../runtime/cache.ts');
const { fetchAioStreams } = require('./aiostreams.ts');
const { annotateStreamCacheInfo, extractInfoHash } = require('./cache-info.ts');
const { hitMatchesTitle, hitMatchesEpisode, hitMatchesImdb } = require('./indexers/title-match.ts');
const {
  EASYNEWS_PLUS_HOST, EASYNEWS_PLUS_PLUS_HOST, easynewsPlusUrl, easynewsPlusPlusUrl,
} = require('./easynews.ts');
const { recordOutcome, isCoolingDown } = require('./source-health.ts') as {
  recordOutcome: (sourceId: string, config: unknown, outcome: 'ok' | 'error' | 'ratelimit', retryAfterMs?: number) => void;
  isCoolingDown: (sourceId: string, config: unknown) => boolean;
};

function retryAfterMs(headers: any): number {
  const raw = Number(headers?.['retry-after']);
  if (Number.isFinite(raw) && raw >= 0) return raw > 1000 ? raw : raw * 1000;
  const date = Date.parse(String(headers?.['retry-after'] || ''));
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : 0;
}

function logOutcome(runtime: any, source: string, outcome: string, started: number, count: number): void {
  if (typeof runtime?.logger !== 'function') return;
  try {
    runtime.logger({ source, outcome, durationMs: Math.max(0, Date.now() - started), count: Number(count) || 0 });
  } catch { /* logging must never break playback */ }
}

// A client-budget timeout is not a broken source: the source may simply be
// slower than the selected "Search time limit". Keeping it out of the shared
// health map stops Fast 3s from cooling down a healthy index for two minutes.
function isTimeoutError(err: any): boolean {
  const code = String(err?.code || '');
  if (code === 'ECONNABORTED' || code === 'ETIMEDOUT' || code === 'ERR_CANCELED') return true;
  return /timeout/i.test(String(err?.message || ''));
}

const SERVICE_NAMES = {
  torbox: 'torbox',
  realdebrid: 'realdebrid',
  alldebrid: 'alldebrid',
  premiumize: 'premiumize',
  debridlink: 'debridlink',
  offcloud: 'offcloud',
};

// Config field names intentionally retain their short legacy forms for the
// latter three providers. Keep that translation here so every upstream addon
// receives the active service credential correctly.
const SERVICE_KEY_FIELDS = {
  torbox: 'torboxApiKey',
  realdebrid: 'rdApiKey',
  alldebrid: 'adApiKey',
  premiumize: 'pmApiKey',
  debridlink: 'dlApiKey',
  offcloud: 'ocApiKey',
};

// Which of the user's active providers a given addon supports (by its own
// service naming). Unknown/unsupported providers are skipped silently.
const SUPPORTED_SERVICES = {
  torrentio:    ['torbox', 'realdebrid', 'alldebrid', 'premiumize', 'debridlink', 'offcloud'],
  comet:        ['realdebrid', 'torbox', 'alldebrid', 'premiumize', 'debridlink', 'offcloud'],
  meteor:       ['realdebrid', 'alldebrid', 'torbox', 'premiumize'],
  mediafusion:  ['realdebrid', 'torbox', 'alldebrid', 'premiumize'],
  jackettio:    ['realdebrid', 'torbox', 'alldebrid', 'premiumize'],
  knaben:       ['realdebrid', 'torbox', 'alldebrid', 'premiumize', 'debridlink', 'offcloud'],
  piratebay:    ['realdebrid', 'torbox', 'alldebrid', 'premiumize', 'debridlink', 'offcloud'],
  yts:          ['realdebrid', 'torbox', 'alldebrid', 'premiumize', 'debridlink', 'offcloud'],
  nyaa:         ['realdebrid', 'torbox', 'alldebrid', 'premiumize', 'debridlink', 'offcloud'],
  therarbg:     ['realdebrid', 'torbox', 'alldebrid', 'premiumize', 'debridlink', 'offcloud'],
  limetorrents: ['realdebrid', 'torbox', 'alldebrid', 'premiumize', 'debridlink', 'offcloud'],
  bitdig:       ['realdebrid', 'torbox', 'alldebrid', 'premiumize', 'debridlink', 'offcloud'],
  torrentdownloads: ['realdebrid', 'torbox', 'alldebrid', 'premiumize', 'debridlink', 'offcloud'],
};

function activePairs(config: any, addonId: any) {
  const supported = (SUPPORTED_SERVICES as Record<string, string[]>)[addonId] || [];
  const pairs = [];
  for (const providerId of Object.keys(SERVICE_NAMES)) {
    const key = config[(SERVICE_KEY_FIELDS as Record<string, any>)[providerId]];
    if (!key) continue;
    if (supported.includes(providerId)) pairs.push([(SERVICE_NAMES as Record<string, any>)[providerId], key]);
  }
  return pairs;
}

function base64Url(s: any) {
  return Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

// Audio languages to exclude (issue #40), as full names: the vocabulary the
// built-in Comet/Meteor configs and LeLibrary's own post-filter share.
function excludedAudioLanguages(config: any) {
  const raw = Array.isArray(config?.filterExcludeAudioLanguages) ? config.filterExcludeAudioLanguages : [];
  const out = [];
  const seen = new Set();
  for (const entry of raw) {
    const text = String(entry || '').trim();
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

// Jackettio accepts one debrid service per configured manifest. Mirroring
// AIOStreams, make one manifest for each active compatible service rather
// than arbitrarily choosing one when a user has more than one provider.
function buildJackettioConfigUrls(config: any) {
  return activePairs(config, 'jackettio').map(([debridId, debridApiKey]) => {
    const settings = {
      maxTorrents: 30,
      priotizePackTorrents: 2,
      excludeKeywords: [],
      debridId,
      debridApiKey,
      hideUncached: false,
      sortCached: [['quality', true], ['size', true]],
      sortUncached: [['seeders', true]],
      forceCacheNextEpisode: false,
      priotizeLanguages: [],
      indexerTimeoutSec: 60,
      metaLanguage: '',
      enableMediaFlow: false,
      mediaflowProxyUrl: '',
      mediaflowApiPassword: '',
      mediaflowPublicIp: '',
      useStremThru: true,
      stremthruUrl: 'https://stremthru.13377001.xyz',
      qualities: [0, 360, 480, 720, 1080, 2160],
      indexers: ['eztv', 'thepiratebay', 'therarbg', 'yts'],
    };
    return `https://jackettio.elfhosted.com/${Buffer.from(JSON.stringify(settings)).toString('base64')}/manifest.json`;
  });
}

const ADDONS = {
  torrentio: {
    name: 'Torrentio',
    logo: 'https://torrentio.strem.fun/images/logo_v1.png',
    baseUrl: 'https://torrentio.strem.fun',
    supportedServices: ['torbox', 'realdebrid', 'alldebrid', 'premiumize', 'debridlink', 'offcloud'],
    // Torrentio moved to a config-path URL: /{key}={value}[|{key}={value}]/manifest.json
    // (e.g. /torbox=<key>/manifest.json). The old /torbox/{key}/ format 404s.
    buildConfigUrl(config: any) {
      const pairs = activePairs(config, 'torrentio');
      if (pairs.length === 0) return `${this.baseUrl}/manifest.json`;
      return `${this.baseUrl}/${pairs.map(([service, key]) => `${service}=${key}`).join('|')}/manifest.json`;
    },
  },
  comet: {
    name: 'Comet',
    logo: 'https://raw.githubusercontent.com/g0ldyy/comet/refs/heads/main/comet/assets/icon.png',
    baseUrl: 'https://comet.feels.legal',
    supportedServices: ['realdebrid', 'torbox', 'alldebrid', 'premiumize', 'debridlink', 'offcloud'],
    // https://comet.feels.legal/{base64config}/manifest.json
    buildConfigUrl(config: any) {
      const debridServices = activePairs(config, 'comet').map(([service, apiKey]) => ({ service, apiKey }));
      if (debridServices.length === 0) return `${this.baseUrl}/manifest.json`;
      const cfg = {
        maxResultsPerResolution: 0,
        maxSize: 0,
        cachedOnly: false,
        removeTrash: true,
        resultFormat: ['all'],
        debridServices,
        enableTorrent: false,
        scrapeDebridAccountTorrents: false,
        debridStreamProxyPassword: '',
        languages: { required: [], exclude: excludedAudioLanguages(config), preferred: [] },
        resolutions: {},
        options: { remove_ranks_under: -10000000000, allow_english_in_languages: false, remove_unknown_languages: false },
      };
      // Comet's API validates the config with Python's base64.b64decode, which
      // needs STANDARD base64 with padding (URL-safe encoding fails with
      // "Incorrect padding" → every request returns "OBSOLETE CONFIGURATION").
      // The JSON is ASCII-heavy so the output never contains URL-breaking + or /.
      return `${this.baseUrl}/${Buffer.from(JSON.stringify(cfg)).toString('base64')}/manifest.json`;
    },
  },
  meteor: {
    name: 'Meteor',
    logo: 'https://meteorfortheweebs.midnightignite.me/static/icon.png',
    baseUrl: 'https://meteorfortheweebs.midnightignite.me',
    supportedServices: ['realdebrid', 'alldebrid', 'torbox', 'premiumize'],
    // Meteor can also search usenet, resolved through TorBox. TorBox only
    // includes usenet on its Pro plan, so it is switched on only when the
    // user's TorBox key is on Pro (looked up once, cached; unknown = off).
    async prepare(config: any) {
      const torbox = activePairs(config, 'meteor').find(([service]: any) => service === 'torbox');
      if (!torbox) return { usenet: false };
      const tb = require('../providers/torbox.ts');
      try { return { usenet: tb.hasTorBoxUsenet(await tb.getTorBoxPlan(torbox[1])) }; }
      catch { return { usenet: false }; }
    },
    // https://meteorfortheweebs.midnightignite.me/{base64urlJSON}/manifest.json
    buildConfigUrl(config: any, extras: any = {}) {
      const debridServices = activePairs(config, 'meteor').map(([service, apiKey]) => ({ service, apiKey }));
      if (debridServices.length === 0) return `${this.baseUrl}/manifest.json`;
      const single = debridServices.length === 1 ? debridServices[0] : null;
      const cfg = {
        debridService: single ? single.service : undefined,
        debridApiKey: single ? single.apiKey : undefined,
        debridServices: single ? undefined : debridServices,
        cachedOnly: false,
        removeTrash: false,
        enableYourMedia: false,
        yourMediaLegacyMode: false,
        showYourMediaStreams: false,
        yourMediaSources: ['torrent'],
        enableUsenet: extras.usenet === true,
        usenetCustomEngines: false,
        removeSamples: false,
        removeAdult: false,
        exclude3D: false,
        enableSeaDex: false,
        minSeeders: 0,
        maxResults: 0,
        maxResultsPerRes: 0,
        maxSize: 0,
        resolutions: [],
        languages: { preferred: [], required: [], exclude: excludedAudioLanguages(config) },
        resultFormat: ['title', 'quality', 'size', 'audio', 'seeders', 'source', 'sublang', 'audiolang'],
        sortOrder: ['pack', 'cached', 'seadex', 'resolution', 'size', 'quality', 'seeders', 'language'],
      };
      return `${this.baseUrl}/${base64Url(JSON.stringify(cfg))}/manifest.json`;
    },
  },
  mediafusion: {
    name: 'MediaFusion',
    logo: 'https://raw.githubusercontent.com/mhdzumair/MediaFusion/refs/heads/main/resources/images/mediafusion_logo.png',
    baseUrl: 'https://mediafusion.elfhosted.com',
    supportedServices: ['realdebrid', 'torbox', 'alldebrid', 'premiumize'],
    // MediaFusion's config is NOT in the URL: it is sent as an
    // `encoded_user_data` header on every request (this is how its own client
    // works). The manifest URL stays plain.
    buildConfigUrl() {
      return `${this.baseUrl}/manifest.json`;
    },
    buildHeaders(config: any) {
      const providers = activePairs(config, 'mediafusion').map(([service, token], i) => ({
        name: i === 0 ? 'Provider' : `Provider ${i + 1}`,
        service,
        token,
        enable_watchlist_catalogs: false,
        qbittorrent_config: null,
        only_show_cached_streams: false,
        use_mediaflow: true,
        sabnzbd_config: null,
        nzbget_config: null,
        nzbdav_config: null,
        easynews_config: null,
        priority: i,
        enabled: true,
      }));
      if (providers.length === 0) return {};
      const cfg = {
        streaming_providers: providers,
        streaming_provider: providers[0],
        stream_template: {
          title: '{addon.name} {if stream.type = torrent }[{service.shortName} {if service.cached}⚡️{else}⏳{/if}]{elif stream.type = usenet}[{service.shortName}{if service.cached}⚡️{else}⏳{/if}]{elif stream.type = telegram}📱{elif stream.type = youtube}▶️{elif stream.type = http}🌐{else}🔗{/if} {if stream.resolution}{stream.resolution}{/if}',
          description: '📂 {stream.name}\n{if stream.filename}📄 {stream.filename} {/if}\n{if stream.type = torrent}🧲 Torrent{elif stream.type = usenet}📰 Usenet/NZB{elif stream.type = http}🔗 Direct Stream{else}📺 {stream.type|title}{/if}\n{if stream.quality}🎥 {stream.quality} {/if}{if stream.codec}🎞️ {stream.codec} {/if}{if stream.bit_depth}{stream.bit_depth}-bit {/if}\n{if stream.hdr_formats}🎨 {stream.hdr_formats|join(\' \')} {/if}{if stream.audio_formats}🎧 {stream.audio_formats|join(\' \')} {/if}{if stream.channels}🔊 {stream.channels|join(\' \')} {/if}\n{if stream.size > 0}📦 {stream.size|bytes}{if stream.folderSize > stream.size} / {stream.folderSize|bytes}{/if} {/if}{if stream.seeders > 0}👤 {stream.seeders} seeders {/if}\n{if stream.languages}🌐 {stream.languages|join(\' | \')}{/if}\n🔗 {stream.source}{if stream.release_group} | 🏷️ {stream.release_group}{/if}{if stream.uploader} | 🧑‍💻 {stream.uploader}{/if}',
        },
        selected_catalogs: [],
        selected_resolutions: ['4k', '2160p', '1440p', '1080p', '720p', '576p', '480p', '360p', '240p', null],
        enable_catalogs: true,
        enable_imdb_metadata: false,
        min_size: 0,
        max_size: 'inf',
        max_streams_per_resolution: 500,
        max_streams: 100,
        torrent_sorting_priority: [
          { key: 'cached', direction: 'desc' },
          { key: 'resolution', direction: 'desc' },
          { key: 'quality', direction: 'desc' },
          { key: 'size', direction: 'desc' },
          { key: 'language', direction: 'desc' },
          { key: 'seeders', direction: 'desc' },
          { key: 'created_at', direction: 'desc' },
        ],
        nudity_filter: ['Disable'],
        certification_filter: ['Disable'],
        language_sorting: ['English', 'Spanish', 'Portuguese', 'French', 'German', null],
        quality_filter: ['BluRay/UHD', 'WEB/HD', 'DVD/TV/SAT', 'CAM/Screener', 'Unknown'],
        hdr_filter: ['HDR10', 'HDR10+', 'Dolby Vision', 'HLG', 'SDR', 'Unknown'],
        api_password: '',
        live_search_streams: true,
        include_anime: true,
        enable_telegram_streams: false,
        enable_acestream_streams: false,
        stream_type_grouping: 'separate',
        stream_type_order: ['torrent', 'usenet', 'telegram', 'http', 'acestream', 'youtube'],
        provider_grouping: 'separate',
        stream_name_filter_mode: 'disabled',
        stream_name_filter_patterns: [],
        stream_name_filter_use_regex: false,
        telegram_config: null,
      };
      return { encoded_user_data: base64Url(JSON.stringify(cfg)) };
    },
  },
  // Easynews+ / Easynews++: Usenet streaming from an Easynews account, with no
  // debrid provider involved. The login is sealed in the keys and the whole
  // configuration lives in the manifest URL built here (streams/easynews.ts).
  easynewsplus: {
    name: 'Easynews+',
    logo: '/addon-logos/easynews.png',
    baseUrl: EASYNEWS_PLUS_HOST,
    supportedServices: [],
    providerIndependent: true,
    buildConfigUrls(config: any) {
      const url = easynewsPlusUrl(config);
      return url ? [url] : [];
    },
    buildConfigUrl(config: any) {
      return easynewsPlusUrl(config) || `${EASYNEWS_PLUS_HOST}/manifest.json`;
    },
  },
  easynewspp: {
    name: 'Easynews++',
    logo: '/addon-logos/easynews.png',
    baseUrl: EASYNEWS_PLUS_PLUS_HOST,
    supportedServices: [],
    providerIndependent: true,
    buildConfigUrls(config: any) {
      const url = easynewsPlusPlusUrl(config);
      return url ? [url] : [];
    },
    buildConfigUrl(config: any) {
      return easynewsPlusPlusUrl(config) || `${EASYNEWS_PLUS_PLUS_HOST}/manifest.json`;
    },
  },
  jackettio: {
    name: 'Jackettio',
    logo: 'https://raw.githubusercontent.com/Jackett/Jackett/bbea5febd623f6e536e11aa1fa8d6674d8d4043f/src/Jackett.Common/Content/jacket_medium.png',
    baseUrl: 'https://jackettio.elfhosted.com',
    supportedServices: ['realdebrid', 'torbox', 'alldebrid', 'premiumize'],
    buildConfigUrls: buildJackettioConfigUrls,
  },
};

const ADDON_LIST = [
  { id: 'piratebay',    name: 'The Pirate Bay', logo: '/addon-logos/tpb.svg', desc: 'The largest public torrent index, resolved through your debrid account.', kind: 'native' },
  { id: 'therarbg',     name: 'TheRARBG',     logo: '/addon-logos/therarbg.png', desc: 'Movies and series from the RARBG successor index.', kind: 'native' },
  { id: 'yts',          name: 'YTS',          logo: '/addon-logos/yts.svg', desc: 'Movie releases in many qualities.', kind: 'native' },
  { id: 'limetorrents', name: 'LimeTorrents', logo: '/addon-logos/limetorrents.png', desc: 'Long-running public torrent index.', kind: 'native' },
  { id: 'bitdig',       name: 'BitTorrent DHT', logo: '/addon-logos/btdig.png', desc: 'Searches the DHT itself for releases smaller trackers miss.', kind: 'native' },
  { id: 'torrentdownloads', name: 'TorrentDownloads', logo: '/addon-logos/torrentdownloads.png', desc: 'Public index with older and niche releases.', kind: 'native' },
  { id: 'nyaa',         name: 'Nyaa',         logo: '/addon-logos/nyaa.png', desc: 'Anime-focused public index.', kind: 'native' },
  { id: 'knaben',       name: 'KNABEN',       logo: '/addon-logos/knaben.png', desc: 'Public torrent index, resolved through your debrid account.', kind: 'native' },
  { id: 'torrentio',    name: 'Torrentio',    logo: ADDONS.torrentio.logo,    desc: 'Torrent + debrid streams from a wide provider network.', kind: 'community' },
  { id: 'comet',        name: 'Comet',        logo: ADDONS.comet.logo,        desc: "Stremio's fast torrent/debrid stream addon.", kind: 'community' },
  { id: 'meteor',       name: 'Meteor',       logo: ADDONS.meteor.logo,       desc: 'Torrent and debrid streams, plus Usenet with TorBox Pro.', kind: 'community' },
  { id: 'mediafusion',  name: 'MediaFusion',  logo: ADDONS.mediafusion.logo,  desc: 'Universal streams for movies, series and anime.', kind: 'community' },
  { id: 'jackettio',    name: 'Jackettio',    logo: ADDONS.jackettio.logo,    desc: 'Extra tracker results, configured with your existing debrid account.', kind: 'community' },
  { id: 'easynewsplus', name: 'Easynews+',    logo: '/addon-logos/easynews.png', desc: 'Usenet search and streams from your Easynews account.', kind: 'usenet' },
  { id: 'easynewspp',   name: 'Easynews++',   logo: '/addon-logos/easynews.png', desc: 'Easynews with strict title matching, quality sorting and language tags.', kind: 'usenet' },
];

// No hard caps: the resolution filter and total cap in discovery.js handle
// stream selection. AIOStreams has no cap either; the filter is the gate.

// Some addons answer a rejected login with an unplayable placeholder row
// (`notWebReady`, example.com/error). Left alone it was tagged as an instant
// cached stream and autoplay opened the error URL. Keep our own play refs,
// drop every other unplayable row, and leave a notice instead of a fake stream.
function playableAddonRows(streams: any[]): any[] {
  return streams.filter((stream: any) => stream && !(
    stream.notWebReady === true && !String(stream.url || '').startsWith('lelibrary-play://')
  ));
}

function addonErrorNotice(addonName: string): any {
  const origin = String(process.env.BASE_URL || 'https://lelibrary.uk').replace(/\/+$/, '');
  return {
    name: `⚠️ ${addonName} needs attention`,
    description: 'Its last answer was a login error. Check the saved credentials in Setup.',
    url: `${origin}/stream-notice`,
    behaviorHints: { notWebReady: false },
    _notice: true,
    _transientNotice: true,
  };
}

// Fetch one addon's streams for a `tt:` id. Returns [] on any failure: one
// slow/broken addon must never fail the whole response.
async function fetchAddonStreams(addonId: any, config: any, type: any, ttId: any, timeoutMs = 15000, runtime: any = {}) {
  const started = Date.now();
  const addon = (ADDONS as Record<string, any>)[addonId];
  if (!addon) return [];
  try {
    const extras = typeof addon.prepare === 'function' ? await addon.prepare(config) : {};
    const manifestUrls = typeof addon.buildConfigUrls === 'function'
      ? addon.buildConfigUrls(config)
      : [addon.buildConfigUrl(config, extras)];
    if (!manifestUrls.length) return [];
    const responses = await Promise.all(manifestUrls.map((manifestUrl: any) => {
      const streamUrl = manifestUrl.replace(/\/manifest\.json$/, '') + `/stream/${type}/${ttId}.json`;
      const headers = {
        'User-Agent': 'LeLibrary/2.0 (+https://github.com/LeLibrary/LeLibrary)',
        Accept: 'application/json',
        ...(typeof addon.buildHeaders === 'function' ? addon.buildHeaders(config) : {}),
      };
      // 4xx used to arrive here as a "successful" empty answer. Only 2xx is
      // success; 403/429/5xx go through the shared health map so a broken
      // source is skipped for a cooldown instead of being called every time.
      return axios.get(streamUrl, { headers, timeout: timeoutMs, validateStatus: (s: any) => s >= 200 && s < 300 })
        .then((res: any) => {
          const rows = Array.isArray(res.data?.streams) ? res.data.streams : [];
          recordOutcome(addonId, config, 'ok');
          logOutcome(runtime, addonId, 'ok', started, rows.length);
          return rows;
        })
        .catch((err: any) => {
          if (isTimeoutError(err)) {
            logOutcome(runtime, addonId, 'timeout', started, 0);
            return [];
          }
          const status = Number(err?.response?.status);
          const outcome = status === 429 ? 'ratelimit' : 'error';
          recordOutcome(addonId, config, outcome, retryAfterMs(err?.response?.headers));
          logOutcome(runtime, addonId, outcome, started, 0);
          return [];
        });
    }));
    const rawStreams = responses.flat();
    const streams = playableAddonRows(rawStreams);
    if (streams.length === 0) {
      if (rawStreams.length > 0) {
        console.warn(`[StreamAddons] ${addon.name} returned ${rawStreams.length} unplayable row(s) for ${ttId}`);
        return [addonErrorNotice(addon.name)];
      }
      return [];
    }
    if (rawStreams.length !== streams.length) {
      console.warn(`[StreamAddons] ${addon.name}: dropped ${rawStreams.length - streams.length} unplayable row(s) for ${ttId}`);
    }
    // Tag each stream with its source addon so reformatting can show WHERE it
    // came from (name for display, id for the formatter's service badge);
    // capped per addon to the best few (addons sort best-first).
    return streams.map((s: any) => ({
      ...s,
      _sourceAddon: addon.name,
      _sourceAddonId: addonId,
      // A provider-independent source (Easynews) is its own badge: there is no
      // debrid account to label it with, and its links are available on demand,
      // so "Strictly cached" must keep them.
      ...(addon.providerIndependent ? { _debridProviderId: addonId, isCached: true } : {}),
      name: s.name ? `${s.name}` : addon.name,
      description: s.description ? `${s.description}\n⚡ ${addon.name}` : `⚡ ${addon.name}`,
    }));
  } catch (err: any) {
    console.warn(`[StreamAddons] ${addon.name} fetch failed for ${ttId}: ${err.message}`);
    return [];
  }
}

// Knaben v2 query. A year in front of an episode tag returns nothing at all
// (checked 2026-12-01: "Severance 2022 S01E02" -> 0 hits, "Severance S01E02"
// -> 5), so episodes carry only the code and films keep the year to separate
// remakes. Pure.
function knabenQuery(type: any, title: any, year: any, season: any, episode: any): string {
  const name = String(title || '').trim();
  if (!name) return '';
  if (type === 'series') {
    const s = String(season || '').padStart(2, '0');
    const e = String(episode || '').padStart(2, '0');
    return `${name} S${s}E${e}`.trim();
  }
  return [name, String(year || '').trim()].filter(Boolean).join(' ');
}

async function fetchKnabenStreams(config: any, type: any, title: any, year: any, season: any, episode: any, token: any, requestOrigin: any, onOutcome?: (outcome: 'ok' | 'error', err?: any) => void, anime = false, imdbId = '') {
  if (!title || !token || !requestOrigin) return [];
  const query = knabenQuery(type, title, year, season, episode);
  try {
    // Knaben v1 POST (search_type score) started returning unrelated software
    // rows for every query (issue #30). v2 GET with a media category answers
    // correctly, so use that: movies -> 3000000, series -> 2000000.
    const category = type === 'series' ? '2000000' : '3000000';
    const res = await axios.get('https://api.knaben.org/v2/search', {
      params: { q: query, s: 30, c: category },
      timeout: 8000, headers: { 'User-Agent': 'LeLibrary/2.0 (+https://github.com/LeLibrary/LeLibrary)', Accept: 'application/json' },
    });
    // A keyword search for a numeric title ("12 12 12") answers with anything
    // containing those tokens, so keep only hits that carry the whole title
    // (issue #33). Titles with a real word are left to the index's ranking.
    const hits = (Array.isArray(res.data?.hits) ? res.data.hits : [])
      .filter((hit: any) => hitMatchesTitle(hit?.title, title, anime)
        && (anime || hitMatchesEpisode(hit?.title, season, episode))
        && hitMatchesImdb(hit?.imdbId, imdbId));
    const providers = require('../providers/index.ts').activeProviders(config);
    const origin = String(requestOrigin).replace(/\/+$/, '');
    const out = [];
    const magnets = new Map();
    const seenProviderHashes = new Set();
    for (const hit of hits) {
      const hash = String(hit?.hash || '').trim().toLowerCase();
      if (!/^[a-f0-9]{40}$/.test(hash)) continue;
      const name = String(hit.title || '').slice(0, 300);
      if (!name) continue;
      const rawMagnet = typeof hit.magnetUrl === 'string' && hit.magnetUrl.startsWith('magnet:?') ? hit.magnetUrl : '';
      const magnet = rawMagnet || `magnet:?xt=urn:btih:${hash}&dn=${encodeURIComponent(name)}`;
      magnets.set(hash, magnet);
      for (const provider of providers) {
        const providerHash = `${provider}:${hash}`;
        if (seenProviderHashes.has(providerHash)) continue;
        seenProviderHashes.add(providerHash);
        out.push({
          name: `${name} [${provider.toUpperCase()}]`,
          description: `🧲 KNABEN · ${hit.tracker || 'Torrent'} · ${Number(hit.seeders) || 0} seeders${hit.bytes ? ` · ${(Number(hit.bytes) / 1073741824).toFixed(1)} GB` : ''}`,
          url: `${origin}/${encodeURIComponent(token)}/knaben/play/${provider}/${hash}.json?name=${encodeURIComponent(name)}&season=${encodeURIComponent(season || '')}&episode=${encodeURIComponent(episode || '')}`,
          behaviorHints: { filename: name, videoSize: Number(hit.bytes) || undefined },
          _sourceAddon: 'KNABEN', _sourceAddonId: 'knaben', _debridProviderId: provider,
          _infoHash: hash,
          _knabenSeeders: Number(hit.seeders) || 0,
        });
      }
    }
    await streamCache.mset([...magnets].map(([hash, magnet]) => ({ key: streamCache.makeKey('knabenmagnet', hash), value: magnet, ttl: 24 * 60 * 60 }))).catch(() => {});
    return out;
  } catch (err: any) {
    onOutcome?.('error', err);
    console.warn(`[StreamAddons] KNABEN search failed: ${err.message}`);
    return [];
  }
}

// Deduplicate merged streams by their URL / infoHash / name.
function dedupeStreams(streams: any) {
  const seen = new Set();
  const out = [];
  for (const s of streams) {
    if (!s || typeof s !== 'object') continue;
    const key = s.infoHash || s.url || s.name || '';
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

// Returns the configured provider-order difference for two external streams.
// A non-prioritised stream sorts after a configured provider. Kept independent
// of the network code so the final stream sorter can honour this invariant.
function compareExternalProviderPriority(a: any, b: any) {
  const priority = (stream: any) => Number.isFinite(stream?._externalPriority)
    ? stream._externalPriority
    : Number.MAX_SAFE_INTEGER;
  return priority(a) - priority(b);
}

// Aggregate streams from all enabled addons for a `tt:` id, in parallel.
// Use one shared deadline so a hung upstream cannot hold the player forever.
// Do not return merely because the first fast addons produced enough rows:
// that made Comet/MediaFusion hide slower enabled addons such as Torrentio and
// Jackettio. The response now includes every selected addon that answers
// before the deadline.
const EXTERNAL_TIME_BUDGET_MS = Math.max(4000, Math.min(15000, parseInt(process.env.EXTERNAL_STREAM_BUDGET_MS ?? '', 10) || 6000));
// "Your own" stream addons (StreamNZB, a personal AIOStreams, ...). The link
// is secret: it lives in the sealed keys as customAddon1..3 and only reaches
// here through the runtime config. The plain config holds just the display
// name ({ id: 'custom-1', name }). Fetching goes through the AIOStreams
// connector core: HTTPS, public hosts only (unless the operator opts in),
// pinned DNS, no redirects, bounded size, cooldown and a recursion fuse.
const CUSTOM_ADDON_IDS = ['custom-1', 'custom-2', 'custom-3'];
const MAX_CUSTOM_ADDONS = CUSTOM_ADDON_IDS.length;

function customAddonSlot(id: any): number | null {
  const match = /^custom-([1-3])$/.exec(String(id || ''));
  return match ? Number(match[1]) : null;
}

function customAddonName(config: any, id: any): string {
  const list = Array.isArray(config?.customAddons) ? config.customAddons : [];
  const entry = list.find((row: any) => row && row.id === id);
  const name = entry && typeof entry.name === 'string' ? entry.name.trim() : '';
  return name ? name.slice(0, 60) : 'Your addon';
}

// Stream addons this instance cannot reach (e.g. Torrentio blocks the hosted
// server's IP with a Cloudflare 403). Set by the operator, comma-separated:
// STREAM_ADDONS_UNAVAILABLE=torrentio. They are skipped instead of returning an
// "Unavailable (HTTP 403)" row, and the setup pages show them as unavailable.
function unavailableStreamAddons(): string[] {
  return String(process.env.STREAM_ADDONS_UNAVAILABLE || '')
    .split(',').map((id) => id.trim().toLowerCase()).filter((id) => /^[a-z0-9-]{1,40}$/.test(id));
}

// Native hash-based indexers (no manifest, no account): their hits resolve
// through the user's debrid account exactly like Knaben rows.
const NATIVE_INDEXER_IDS = ['piratebay', 'yts', 'nyaa', 'therarbg', 'limetorrents', 'bitdig', 'torrentdownloads'];

// "Your own" indexer boxes (Jackett/Prowlarr/Torznab/Newznab). The box URL
// and API key are secrets: they live sealed as indexer1url/key + indexer2url/
// key and only reach here through the merged config. The plain config holds
// just { id, name, type } so a box can be ordered and labelled.
const INDEXER_BOX_IDS = ['indexer-1', 'indexer-2'];
const MAX_INDEXER_BOXES = INDEXER_BOX_IDS.length;

function indexerBoxSlot(id: any): number | null {
  const match = /^indexer-([12])$/.exec(String(id || ''));
  return match ? Number(match[1]) : null;
}

function indexerBoxRef(config: any, id: any): any {
  const list = Array.isArray(config?.customIndexers) ? config.customIndexers : [];
  return list.find((row: any) => row && row.id === id) || null;
}

// A release's identity for "Hide repeated releases": the file name without its
// provider label, normalised, plus its size. Pure.
function releaseKey(stream: any): string {
  const filename = stream?.behaviorHints?.filename || stream?.name || '';
  const normalised = String(filename)
    .replace(/\s*\[[A-Z]{2,10}\]\s*$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
  const size = Number(stream?.behaviorHints?.videoSize || stream?.size || 0) || 0;
  return `${normalised}|${size}`;
}

// Apply the per-box search options to the priority-ordered responses (index i
// is priority i). "Search lower priorities only as a fallback" drops a box
// whose higher-priority sources already answered; "Hide repeated releases"
// drops rows whose release already came from a higher-priority source. Pure.
function applyIndexerBoxOptions(ids: any[], responses: any[][], config: any): any[] {
  const out: any[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < ids.length; i += 1) {
    const rows = Array.isArray(responses[i]) ? responses[i] : [];
    const ref = indexerBoxSlot(ids[i]) !== null ? indexerBoxRef(config, ids[i]) : null;
    if (ref?.fallbackOnly && responses.slice(0, i).some((above: any) => Array.isArray(above) && above.length > 0)) {
      continue;
    }
    for (const row of rows) {
      const key = releaseKey(row);
      if (ref?.hideRepeated && seen.has(key)) continue;
      seen.add(key);
      out.push(row);
    }
  }
  return out;
}

// Our own hash-based sources (Knaben, the native public indexes and the
// user's Torznab/Newznab boxes) report no cache state. The debrid cache check
// fills it in when the setup asked for cached rows (issue #29).
function isOwnIndexerSource(id: any): boolean {
  return id === 'knaben' || (NATIVE_INDEXER_IDS as string[]).includes(String(id)) || indexerBoxSlot(id) !== null;
}

// Either "Cached only" flavour needs real cache status to filter on.
function wantsCacheStatus(config: any): boolean {
  const filters = (config && typeof config.streamFilters === 'object' && config.streamFilters) || {};
  return Boolean(filters.cachedOnly || filters.cachedOnlyStrict || config?.filterCachedOnly || config?.filterCachedStrict);
}

// Ask the provider for the real cache state. Own indexer rows need it when a
// cached-only filter is on; community addon rows (Torrentio, Comet,
// AIOStreams, ...) are verified for every request so their addon-reported
// markers can never put a false cached badge on a stream. Best effort and
// bounded: providers without a batch endpoint stay addon-reported, and a
// supported provider answer that says false always wins over a marker.
async function markRowCacheStatus(id: any, rows: any[], config: any, remainingMs: any = undefined): Promise<any[]> {
  if (!Array.isArray(rows) || rows.length === 0) return rows;
  const ownIndexer = isOwnIndexerSource(id);
  if (ownIndexer && !wantsCacheStatus(config)) return rows;
  const cacheModule = require('../providers/cache-status.ts');
  const { checkCacheStatus, annotateCacheStatus, cacheCheckConfiguredProviders } = cacheModule;
  const configured = new Set<string>(cacheCheckConfiguredProviders(config));
  if (!configured.size) return rows;
  const pairs: { provider: string; hash: string }[] = [];
  const verifyRows: any[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const provider = String(row._debridProviderId || '');
    if (!configured.has(provider)) continue;
    const hash = String(row._infoHash || row.infoHash || extractInfoHash(row) || '').toLowerCase();
    if (!/^[a-f0-9]{40}$/.test(hash)) continue;
    pairs.push({ provider, hash });
    verifyRows.push(row);
  }
  if (!pairs.length) return rows;
  // Rows being checked are unknown until the provider answers; this also
  // keeps a timed-out snapshot honest if the check outlives the deadline.
  for (const row of verifyRows) row._cachePending = true;
  let status = new Map<string, boolean>();
  try {
    status = await checkCacheStatus(config, pairs, { timeoutMs: remainingMs });
  } catch {
    status = new Map();
  }
  const out = annotateCacheStatus(rows, status);
  if (!ownIndexer) {
    // Community markers are not proof: only keep cached/uncached when the
    // provider confirmed it for this exact provider+hash. A failed or skipped
    // verification leaves the row unknown (no cached badge, strict drops it,
    // loose keeps it).
    for (const row of verifyRows) {
      const provider = String(row._debridProviderId || '');
      const hash = String(row._infoHash || row.infoHash || extractInfoHash(row) || '').toLowerCase();
      const verified = status.get(`${provider}:${hash}`);
      row.isCached = typeof verified === 'boolean' ? verified : null;
    }
  }
  for (const row of verifyRows) delete row._cachePending;
  return out;
}

// Per-setup external timeout (the Streams box preset). A setup can only
// shorten the operator budget, never exceed it: the value is clamped to
// [2000, EXTERNAL_TIME_BUDGET_MS]. Anything else falls back to the caller's
// budget (the client integration policy, else the operator default). Pure.
function resolveExternalBudget(setupMs: any, fallbackMs: any): any {
  const wanted = Number(setupMs);
  if (Number.isFinite(wanted) && wanted > 0) return Math.max(2000, Math.min(EXTERNAL_TIME_BUDGET_MS, wanted));
  return fallbackMs;
}

// Fan out to every enabled source. Returns the finished promise plus a
// snapshot of what has already arrived, so the discovery bridge can answer as
// soon as the owned copy is ready (issue #25) without waiting for sources that
// are still scraping. The snapshot keeps the configured priority order.
function startExternalStreams(addonIds: any, config: any, type: any, ttId: string | undefined, timeBudgetMs = EXTERNAL_TIME_BUDGET_MS, runtime: any = {}) {
  const AIOSTREAMS_ID = 'aiostreams';
  const empty = { promise: Promise.resolve<any[]>([]), snapshot: () => [] as any[] };
  if (!ttId) return empty;
  const unavailable = new Set(unavailableStreamAddons());
  const ids = Array.isArray(addonIds)
    ? addonIds.filter((id: any) => !unavailable.has(String(id))
      && ((ADDONS as Record<string, any>)[id] || id === AIOSTREAMS_ID || id === 'knaben' || (NATIVE_INDEXER_IDS as string[]).includes(String(id)) || customAddonSlot(id) !== null || indexerBoxSlot(id) !== null))
    : [];
  if (ids.length === 0) return empty;
  const normType = type === 'anime' ? 'series' : type;
  const budgetMs = Number.isFinite(timeBudgetMs)
    ? Math.max(2000, Math.min(EXTERNAL_TIME_BUDGET_MS, timeBudgetMs))
    : EXTERNAL_TIME_BUDGET_MS;
  const deadline = Date.now() + budgetMs;

  // Fetch in parallel, but assemble in the configured order. Appending each
  // response as it completes made faster providers (usually Comet) jump ahead
  // of a user's first choice. `_externalPriority` is intentionally retained
  // until discovery.js has applied the final per-provider stream ordering.
  // Rows that already arrived, kept by configured priority.
  const settled: any[] = new Array(ids.length);
  const snapshot = () => dedupeStreams(applyIndexerBoxOptions(
    ids,
    ids.map((_id: any, index: number) => (Array.isArray(settled[index]) ? settled[index] : []).map((row: any) => {
      if (!row || typeof row !== 'object' || !row._cachePending) return row;
      const { _cachePending, ...rest } = row;
      return { ...rest, isCached: null };
    })),
    config,
  ));
  const fetchOne = async (id: any, priority: number) => {
    const started = Date.now();
    // Discovery series ids carry :season:episode; the indexers compare the bare
    // IMDb id (issue #37).
    const imdbId = String(ttId || '').split(':')[0];
    let reported = false;
    // KNABEN and the indexer fetchers swallow their own errors, so they report
    // the real outcome through this callback instead of being marked 'ok' on
    // every failure.
    const reportOutcome = (outcome: 'ok' | 'error', err?: any) => {
      if (reported) return;
      reported = true;
      if (outcome === 'error' && isTimeoutError(err)) {
        logOutcome(runtime, id, 'timeout', started, 0);
        return;
      }
      const status = Number(err?.response?.status);
      const label = status === 429 ? 'ratelimit' : outcome;
      recordOutcome(id, config, label, retryAfterMs(err?.response?.headers));
      logOutcome(runtime, id, label, started, 0);
    };
    // Every source except the AIOStreams connector shares the health map;
    // the connector cools down on its own fingerprint.
    if (id !== AIOSTREAMS_ID && isCoolingDown(id, config)) {
      console.log(`[StreamAddons] ${id} cooling down; skipped`);
      logOutcome(runtime, id, 'cooldown', started, 0);
      return [];
    }
    let span = `external:${String(id).toLowerCase().replace(/[^a-z0-9]/g, '') || 'unknown'}`;
    let timed: <T>(name: string, fn: () => Promise<T> | T) => Promise<T>;
    try {
      const perf = require('../middleware/perf-timing.ts');
      timed = (name, fn) => perf.timeSpan(runtime.trace, name, fn);
    } catch { timed = (_name: string, fn: () => Promise<any> | any) => fn(); }
    try {
      // Never let an individual source outlive the shared deadline.
      const remaining = Math.max(1, deadline - Date.now());
      if (id === AIOSTREAMS_ID) {
        // Personal AIOStreams connector. Its configured URL is server-held, so
        // it arrives via runtime (never config/token/cache). The connector core
        // handles coalescing, cooldown, SSRF checks and the recursion fuse.
        const url = runtime.aioStreams && runtime.aioStreams.url;
        if (!url) return [];
        const { streams } = await timed(span, () => fetchAioStreams({
          url, type: normType, id: ttId,
          timeoutMs: remaining,
          userKeyHash: runtime.aioStreams.userKeyHash || '',
        }));
        return streams.map((stream: any) => ({
          ...stream,
          _sourceAddon: 'AIOStreams',
          _sourceAddonId: AIOSTREAMS_ID,
          name: stream.name ? `${stream.name}` : 'AIOStreams',
          description: stream.description ? `${stream.description}\n⚡ AIOStreams` : '⚡ AIOStreams',
          _externalPriority: priority,
        }));
      }
      const slot = customAddonSlot(id);
      if (slot !== null) {
        const url = typeof config?.[`customAddon${slot}`] === 'string' ? config[`customAddon${slot}`] : '';
        if (!url) return [];
        const label = customAddonName(config, id);
        const { streams } = await timed(span, () => fetchAioStreams({
          url, type: normType, id: ttId,
          timeoutMs: remaining,
          userKeyHash: String(runtime.aioStreams?.userKeyHash || (() => { try { return require('../providers/index.ts').getUserKey(config); } catch { return 'anon'; } })()),
        }));
        return streams.map((stream: any) => ({
          ...stream,
          _sourceAddon: label,
          _sourceAddonId: id,
          name: stream.name ? `${stream.name}` : label,
          description: stream.description ? `${stream.description}\n⚡ ${label}` : `⚡ ${label}`,
          _externalPriority: priority,
        }));
      }
      if (id === 'knaben') {
        const meta = await runtime.knabenMetadata;
        const streams = await timed(span, () => fetchKnabenStreams(config, normType, meta?.title, meta?.year, runtime.season, runtime.episode, runtime.token, runtime.origin, reportOutcome, type === 'anime', imdbId));
        if (!reported) reportOutcome('ok');
        return streams.map((stream: any) => ({ ...stream, _externalPriority: priority }));
      }
      if ((NATIVE_INDEXER_IDS as string[]).includes(id)) {
        const meta = await runtime.knabenMetadata;
        // Nyaa is an anime index: searched for a normal film or show it answers
        // with unrelated anime episodes (issue #33), so only anime asks it.
        if (id === 'nyaa' && (type !== 'anime' || (config as any)?.hideAnime)) return [];
        const providers = require('../providers/index.ts').activeProviders(config);
        const media = { title: meta?.title, year: meta?.year, type: normType, anime: type === 'anime', season: runtime.season, episode: runtime.episode, imdbId };
        const streams = await timed(span, () => require('./indexers/index.ts').fetchIndexerStreams(id, media, providers, runtime.token, runtime.origin, remaining, reportOutcome));
        if (!reported) reportOutcome('ok');
        return streams.map((stream: any) => ({ ...stream, _externalPriority: priority }));
      }
      const boxSlot = indexerBoxSlot(id);
      if (boxSlot !== null) {
        const ref = indexerBoxRef(config, id);
        if (!ref) return [];
        const meta = await runtime.knabenMetadata;
        const providers = require('../providers/index.ts').activeProviders(config);
        const media = { title: meta?.title, year: meta?.year, type: normType, anime: type === 'anime', season: runtime.season, episode: runtime.episode, imdbId };
        const secrets = { url: config?.[`indexer${boxSlot}url`], apiKey: config?.[`indexer${boxSlot}key`] };
        const streams = await timed(span, () => require('./indexers/index.ts').fetchBoxStreams(ref, secrets, media, providers, runtime.token, runtime.origin, remaining, reportOutcome));
        if (!reported) reportOutcome('ok');
        return streams.map((stream: any) => ({ ...stream, _externalPriority: priority }));
      }
      const streams = await timed(span, () => fetchAddonStreams(id, config, normType, ttId, remaining, runtime));
      return streams.map((stream: any) => ({ ...stream, _externalPriority: priority }));
    } catch (err: any) {
      if (id === 'knaben' || (NATIVE_INDEXER_IDS as string[]).includes(String(id)) || indexerBoxSlot(id) !== null) {
        reportOutcome('error', err);
      }
      console.warn(`[StreamAddons] ${id} error: ${err.message}`);
      return [];
    }
  };
  const all = Promise.all(ids.map((id: any, priority: number) => fetchOne(id, priority)
    .then((rows: any) => {
      const annotated = annotateStreamCacheInfo(rows);
      // Make fetched rows visible to the shared deadline immediately; the
      // provider cache check may finish after it and replaces this snapshot.
      const checking = markRowCacheStatus(id, annotated, config, Math.max(0, deadline - Date.now()));
      settled[priority] = annotated;
      return checking.then((verified: any) => {
        settled[priority] = verified;
        return verified;
      });
    }))).then((responses: any[]) => dedupeStreams(applyIndexerBoxOptions(ids, responses, config)));

  // One shared deadline for the whole fan-out. A hanging source used to hold
  // the response open past its own budget; the timer returns whatever has
  // already arrived, still in configured priority order. Late arrivals cannot
  // reorder anything because `settled` is indexed by configured position.
  const promise = new Promise<any>((resolve) => {
    let finished = false;
    const finish = (rows: any) => {
      if (finished) return;
      finished = true;
      resolve(rows);
    };
    const timer = setTimeout(() => finish(snapshot()), Math.max(0, deadline - Date.now()));
    if (typeof timer.unref === 'function') timer.unref();
    all.then((rows: any) => { clearTimeout(timer); finish(rows); },
      () => { clearTimeout(timer); finish(snapshot()); });
  });
  return { promise, snapshot };
}

async function fetchExternalStreams(addonIds: any, config: any, type: any, ttId: string | undefined, timeBudgetMs = EXTERNAL_TIME_BUDGET_MS, runtime: any = {}) {
  return startExternalStreams(addonIds, config, type, ttId, timeBudgetMs, runtime).promise;
}


export interface StreamAddonsApi {
  EXTERNAL_TIME_BUDGET_MS: any;
  resolveExternalBudget: any;
  CUSTOM_ADDON_IDS: any;
  MAX_CUSTOM_ADDONS: any;
  customAddonSlot: any;
  INDEXER_BOX_IDS: any;
  MAX_INDEXER_BOXES: any;
  indexerBoxSlot: any;
  NATIVE_INDEXER_IDS: any;
  releaseKey: any;
  applyIndexerBoxOptions: any;
  knabenQuery: any;
  markRowCacheStatus: any;
  wantsCacheStatus: any;
  ADDON_LIST: any;
  ADDONS: any;
  buildJackettioConfigUrls: any;
  startExternalStreams: any;
  fetchExternalStreams: any;
  unavailableStreamAddons: any;
  dedupeStreams: any;
  compareExternalProviderPriority: any;
}

module.exports = {
  EXTERNAL_TIME_BUDGET_MS,
  resolveExternalBudget,
  unavailableStreamAddons,
  CUSTOM_ADDON_IDS,
  MAX_CUSTOM_ADDONS,
  INDEXER_BOX_IDS,
  MAX_INDEXER_BOXES,
  indexerBoxSlot,
  NATIVE_INDEXER_IDS,
  releaseKey,
  applyIndexerBoxOptions,
  knabenQuery,
  markRowCacheStatus,
  wantsCacheStatus,
  customAddonSlot,
  ADDON_LIST,
  ADDONS,
  buildJackettioConfigUrls,
  startExternalStreams,
  fetchExternalStreams,
  dedupeStreams,
  compareExternalProviderPriority,
} satisfies StreamAddonsApi;
