# StreamUp (sUP) integration

LeLibrary supports StreamUp through its client-integration facade. StreamUp
installs an addon by pasting a manifest URL, so the recommended install link is
the StreamUp facade link shown on the setup's finish screens:

```text
https://lelibrary.uk/{token}/i/streamup/manifest.json
```

Use only one LeLibrary install in app: installing both the plain and facade
links can show duplicate collection cards. The plain link
(`https://lelibrary.uk/{token}/manifest.json`) also works; StreamUp falls back
to the sibling `collections.json` beside it.

`{token}` is the setup's install token (`{uuid}.{secret}` on the hosted site, a
legacy token for self-hosted installs). It is a credential — never publish a
real one in issues or screenshots.

## Endpoints

All resources are siblings of the manifest (no query-string client routing):

| Resource | Path |
| --- | --- |
| Manifest | `/{token}/i/streamup/manifest.json` |
| Collections | `/{token}/i/streamup/collections.json` (alias: `nuvio-collections.json`) |
| Catalog | `/{token}/i/streamup/catalog/{type}/{catalogId}.json` |
| Catalog page | `/{token}/i/streamup/catalog/{type}/{catalogId}/{extra}.json` |
| Meta | `/{token}/i/streamup/meta/{type}/{id}.json` |
| Stream | `/{token}/i/streamup/stream/{type}/{id}.json` |

The facade routes run the same handlers as the plain install link. The
StreamUp adapter (`backend/src/client-integrations/adapters/streamup.ts`)
projects the responses described below.

## Manifest

- Dialect: the facade uses the **nuvio** manifest dialect
  (`manifestMode: 'nuvio'`), so folder-backed catalogues behave as they do for
  Nuvio collections. The addon id is host-specific (`community.lelibrary` in
  production, `community.lelibrary.dev` on dev, a generic id for self-hosted
  builds without the private registry).
- Order: search catalogues stay first, then the setup's saved Home/catalogue
  order, then other visible catalogues, then hidden folder-backing catalogues.
  StreamUp should preserve manifest array order.
- Folder-backing catalogues stay **declared** (folders load through them) and
  carry `showInHome: false`, for example `torbox-movies-short`,
  `torbox-movies-long`, `torbox-(movies|series)-added`, Favourites,
  `torbox-(movies|series)-genres`, `-world` and `-decades`. StreamUp hides a
  catalogue with that flag when a collection folder opens it; it does not hide
  a catalogue merely because a folder references it, so My Movies/My Series
  stay visible.
- Compact routes `lelibrary-curated-movie` / `lelibrary-curated-series` are
  declared whenever folder sources use them, and `torbox-collections` is
  declared in the nuvio dialect when owned franchises are enabled.
- Manifest catalogues carry no image field, so visible catalogues in
  "Your Catalogs" are rendered by StreamUp from title posters. Custom artwork
  lives on collection folders (below), not on manifest catalogues.
- The adapter trims the manifest to StreamUp's 250-catalogue read limit.

## Collections

`collections.json` is the Nuvio-style folders document served beside the
manifest. It contains the setup's saved collections first, then legacy curated
packs/imports, plus the owned-franchise collection when enabled. A saved Hub
is hydrated exactly as a Nuvio push hydrates it: missing current folders are
added in Hub order, and the Genres, By Decade and World Cinema folders expand
to **one source per tab**, labelled with `source.genre`.

On the StreamUp facade, folder addon sources use the current `sources` shape
(the plain/Nuvio document keeps legacy `catalogSources`):

```json
{
  "id": "folder-lelibrary-hub-length",
  "title": "Short or Long",
  "tileShape": "LANDSCAPE",
  "hideTitle": false,
  "coverImageUrl": "https://lelibrary.uk/collection-assets/collections/covers/lelibrary-hub-length-v3.jpg?v=3",
  "heroBackdropUrl": "https://lelibrary.uk/collection-assets/collections/covers/lelibrary-hub-length-v3.jpg?v=3",
  "focusGifUrl": "https://lelibrary.uk/collection-assets/collections/gifs/lelibrary-hub-length-focus-v3.gif?v=3",
  "focusGifEnabled": true,
  "sources": [
    { "provider": "addon", "addonId": "community.lelibrary", "catalogId": "torbox-movies-short", "type": "movie", "genre": "" },
    { "provider": "addon", "addonId": "community.lelibrary", "catalogId": "torbox-movies-long", "type": "movie", "genre": "" }
  ]
}
```

The facade also splits just the Hub collection into one single-folder
collection per folder (ids like
`collection-lelibrary-hub--folder-lelibrary-hub-movies`, titled by the folder),
so each Hub folder gets its own Home card in StreamUp. The plain/Nuvio
document keeps the single grouped Hub, and other collections keep their
grouping on every client. Multi-source folders (Short or Long, Genres, By
Decade, World Cinema, Favourites, sleeves such as Recently Added) stay one
folder with one tab per source inside it.

Native TMDB/Trakt sources, when present, stay in `sources` unchanged.

Artwork rules:

- Use the **folder's** `coverImageUrl` (and `heroBackdropUrl` where shown).
  StreamUp does not need a collection-level image.
- LeLibrary-hosted art URLs are absolute HTTPS URLs on the same host as the
  install link, versioned for cache busting. External HTTPS URLs saved on a
  folder pass through unchanged. Relative or private-network URLs are not
  emitted for LeLibrary's own art.

## Catalogs, metas and streams

- Catalog responses are capped at 250 metas per page by the adapter.
- Stream responses keep only playable public rows: public `https:` URLs (no
  credentials, ports, fragments, IPs or local suffixes), `externalUrl` HTTPS
  links, or YouTube ids. Notice rows and non-playable rows are stripped, and
  at most 120 streams are returned.
- Request budgets in the adapter stay inside StreamUp's documented limits:
  manifest 6s, catalog/meta 8.5s, stream 11.5s, external scrape 8s.
- Stream formatting, owned-copy-first ordering, saved playback filters and
  cache-status verification are the shared LeLibrary pipeline; the facade only
  projects the response.

## Verifying an install

1. Install only the facade link above.
2. Open the manifest: check the addon id and that backing catalogues are
   present with `showInHome: false`.
3. Open the sibling `collections.json`: check each folder's `sources`, covers
   and tab expansion (Genres/By Decade/World Cinema carry one source per
   `genre`).
4. Check Home in StreamUp: each Hub folder has its own card. Open one folder
   collection and confirm its cover and per-source tabs (labelled by
   `source.genre`, otherwise the catalogue name).
5. Fetch one backing catalogue directly (for example
   `torbox-movies-long`, or a genres catalogue with a `genre=` extra) to
   confirm it still loads even though it has no standalone card.
