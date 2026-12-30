// StreamUp (Apple TV / iPhone / iPad, streamup.one) installs add-ons by pasting
// a manifest URL, so it takes the plain manifest exactly as Stremio does.
// No deep-link scheme: the app has no custom URL scheme for installs.


interface StreamupManifestInput {
  manifest: any;
  context?: any;
}

interface StreamupResponseInput {
  route: string;
  body: any;
  context?: any;
}

interface StreamupAdapter {
  id: string;
  label: string;
  status: string;
  manifestMode: string;
  manifest: (input: StreamupManifestInput) => any;
  response: (input: StreamupResponseInput) => any;
  requestPolicy: { manifestMs: number; catalogMs: number; metaMs: number; streamMs: number; externalMs: number };
  capabilities: Record<string, any>;
}

const NOTICE_MARKS = ['🚫', 'ℹ', '⚠', '❌', '🔄', '⛔', '🛑', '📊'];
const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const LOCAL_SUFFIX = /\.(?:local|localhost|internal|test|invalid|onion)$/i;

function httpsUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value || value.length > 12000) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return null;
    const host = url.hostname;
    if (!host.includes('.') || host.endsWith('.') || LOCAL_SUFFIX.test(host) || IPV4.test(host) || host.startsWith('[')) return null;
    return url.href;
  } catch {
    return null;
  }
}

function isNoticeRow(stream: Record<string, any>): boolean {
  if (!stream || stream._notice === true || stream._transientNotice === true) return true;
  for (const field of [stream.name, stream.title, stream.description]) {
    const plain = String(field ?? '').replace(/[︎️]/g, '').trim();
    if (!plain) continue;
    if (NOTICE_MARKS.some((mark) => plain.startsWith(mark) || plain.startsWith(`[${mark}`))) return true;
  }
  return false;
}

function streamUpCollections(body: any): any[] {
  if (!Array.isArray(body)) return body;
  const out: any[] = [];
  for (const collection of body) {
    const folders = (Array.isArray(collection?.folders) ? collection.folders : []).map((folder: any, index: number) => {
      const native = Array.isArray(folder?.sources) ? folder.sources : [];
      const addon = (Array.isArray(folder?.catalogSources) ? folder.catalogSources : []).map((source: any) => ({
        provider: 'addon',
        addonId: String(source?.addonId || ''),
        catalogId: String(source?.catalogId || ''),
        type: String(source?.type || 'movie'),
        genre: String(source?.genre || ''),
      }));
      const { catalogSources: _legacy, ...rest } = folder || {};
      return { ...rest, id: String(folder?.id || `folder-${index}`), sources: [...native, ...addon] };
    });
    // sUP groups a collection into one Home card. The operator wants the Hub
    // folders themselves out on Home, so the facade splits just the Hub into
    // one single-folder collection per folder (same covers and per-source
    // tabs inside each folder); every other collection stays grouped.
    if (collection?.id === 'collection-lelibrary-hub' && folders.length > 1) {
      for (const folder of folders) {
        out.push({
          ...collection,
          id: `${collection.id}--${folder.id}`,
          title: String(folder.title || collection.title || 'LeLibrary'),
          folders: [folder],
        });
      }
    } else {
      out.push({ ...collection, folders });
    }
  }
  return out;
}

function streamUpStreams(body: any): any[] {
  const streams = Array.isArray(body?.streams) ? body.streams : [];
  const out: any[] = [];
  for (const stream of streams) {
    if (!stream || typeof stream !== 'object' || isNoticeRow(stream)) continue;
    const playable = httpsUrl(stream.url)
      || (typeof stream.externalUrl === 'string' && httpsUrl(stream.externalUrl))
      || (typeof stream.ytId === 'string' && stream.ytId.trim());
    if (!playable) continue;
    out.push(stream);
    if (out.length >= 120) break;
  }
  return out;
}

const adapter: StreamupAdapter = {
  id: 'streamup',
  label: 'StreamUp',
  status: 'supported',
  manifestMode: 'nuvio',
  // StreamUp reads the manifest as-is, so it keeps every type and id prefix
  // (anime and kitsu included) instead of a projected subset. It reads at
  // most 250 catalogs; trim so an unusually large manifest stays valid.
  manifest: ({ manifest }: StreamupManifestInput) => ({
    ...manifest,
    ...(Array.isArray(manifest?.catalogs) ? { catalogs: manifest.catalogs.slice(0, 250) } : {}),
  }),
  // sUP only plays public https links, drops notice rows, and reads the first
  // 120 streams (keeping at most 50). Strip what its checker would discard,
  // and keep catalog pages inside its 250-title/page limit. Collections are
  // served as `collections.json` beside the manifest (same sibling path as
  // the plain install link); sUP renders each folder's `coverImageUrl` and
  // ignores collection-level art, and manifest catalogs carry no image.
  // The facade emits the current `sources` shape (not legacy
  // `catalogSources`) so sUP can cross-reference folder sources when it
  // honours a catalogue's `showInHome: false`. It also splits the Hub into
  // one collection per folder so each folder gets its own Home card in sUP;
  // the plain/Nuvio document keeps the single grouped Hub.
  response: ({ route, body }: StreamupResponseInput) => {
    if (route === 'stream') return { ...(body || {}), streams: streamUpStreams(body) };
    if (route === 'collections') return streamUpCollections(body);
    if (route === 'catalog') {
      return { ...(body || {}), metas: Array.isArray(body?.metas) ? body.metas.slice(0, 250) : (body?.metas ?? []) };
    }
    return body;
  },
  // sUP's documented read limits: manifest 6.5s, catalog 9s, playback 12s.
  // Leave a margin so its own timeout is never what decides a request.
  requestPolicy: { manifestMs: 6000, catalogMs: 8500, metaMs: 8500, streamMs: 11500, externalMs: 8000 },
  capabilities: {
    resources: ['catalog', 'meta', 'stream'],
    types: ['movie', 'series', 'anime'],
    nativeFolderPush: false,
    acceptsBaseUrl: false,
    search: true,
    directHttpStreams: true,
  },
};

module.exports = adapter;
