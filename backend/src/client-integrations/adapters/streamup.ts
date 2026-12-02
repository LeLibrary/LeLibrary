// StreamUp (Apple TV / iPhone / iPad, streamup.one) installs add-ons by pasting
// a manifest URL, so it takes the plain manifest exactly as Stremio does.
// No deep-link scheme: the app has no custom URL scheme for installs.


interface StreamupManifestInput {
  manifest: any;
  context?: any;
}

interface StreamupAdapter {
  id: string;
  label: string;
  status: string;
  manifestMode: string;
  manifest: (input: StreamupManifestInput) => any;
  capabilities: Record<string, any>;
}

const adapter: StreamupAdapter = {
  id: 'streamup',
  label: 'StreamUp',
  status: 'supported',
  manifestMode: 'stremio',
  // StreamUp reads the manifest as-is, so it keeps every type and id prefix
  // (anime and kitsu included) instead of a projected subset.
  manifest: ({ manifest }: StreamupManifestInput) => manifest,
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
