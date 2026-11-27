// Shared shapes for the native indexer sources (The Pirate Bay, YTS, Nyaa)
// and the self-host Torznab/Newznab boxes. Pure types plus the small query
// and row builders every source shares with the Knaben path.
//
// Fetch-only: these fetchers return infohash hits. Playback is resolved later
// through the user's own debrid account and 302-redirected, exactly like the
// Knaben rows in streamAddons.ts. Video bytes never pass through LeLibrary.

export interface IndexerMedia {
  title: string | null;
  year: string | null;
  type: string;
  season?: number;
  episode?: number;
  imdbId?: string;
}

export interface IndexerHit {
  hash: string;
  name: string;
  size?: number;
  seeders?: number;
  tracker?: string;
}
