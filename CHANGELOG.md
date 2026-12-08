# Changelog

Notes for the current version. Every earlier version is on [GitHub Releases](https://github.com/LeLibrary/LeLibrary/releases).

## [6.3.0]

### Features

- Easynews+ and Easynews++ are available as Usenet sources. One sealed login feeds both addons, the URLs are built on the server, and credentials never enter your config, install link or browser. A setup with no debrid key can still get TMDB rows and streams.
- StreamUp is supported under More apps. It installs the plain manifest URL and imports catalogues through the addon.
- Twelve collection presets build themed folders from TMDB with generated covers, backdrops and focus art. They are offered only where they work: Nuvio Home rows.
- A Home presets menu adds LeLibrary Special, Essentials, Movie night, Binge TV, Family, Anime & animation or Streaming picks in one click, with a row count for each. Presets append to your current Home and skip duplicates on Nuvio and Stremio.
- The Streams sheet is smaller and denser, with All/Public/Community/Usenet pills that filter both lists and show counts. Turning on a Usenet source without an Easynews login opens Accounts and turns the source on after the login is saved.
- Stream settings now use one ordered source list with Sources, Accounts and Rules tabs. Indexer boxes and your own addons hold a visible place in that list, and the Off filter no longer empties itself.
- "Check my install" appears on the Ready and edit pages. It checks the manifest and one catalogue page, and the edit page gets a setup-scoped diagnosis with counts only.
- Saved playback filters are now applied: quality, source, codec, HDR, audio, minimum size and resolution order. Changing a filter invalidates cached streams once.
- Outbound sources share failure memory and cooldown. A 403, 429 or 5xx is a failure, not an empty result, and one hanging source cannot hold the response past the shared deadline.
- Folders in collections can be moved with drag and drop or explicit up and down buttons on touch screens.
- Essentials cards show more detail, a section intro and the debrid lock; the Ready tick is shared across surfaces.

### Fixes

- The indexed library engine bounds background work. A restart registers saved scopes and lets a small worker sync them; it no longer starts a full provider scan, catalog warm and franchise rebuild for every setup at once. On a large hosted instance that stampede grew past the 3 GB container limit, the kernel killed the process, and the restart repeated it every few minutes, so every client felt slow.
- Idle libraries use a slower cadence: a library nobody has opened in the last hour is probed every ten minutes and safety-rescanned every six hours, while an opened library keeps the 30-second probe and ten-minute rescan. Background matching, identity enrichment and genre fill process a rotating slice of saved libraries, and identity claims use a partial index, so a hosted instance with hundreds of setups no longer aggregates every saved library every few seconds.
- Series index results are checked against the requested episode and, when the index reports one, the IMDb id. A short title such as Doc no longer accepts The Good Doctor, and an unreleased episode no longer shows files from other episodes or shows (issue #37).
- The Releases favourites star now appears on every title once the browser is linked, not only titles already in the library, so a favourite can be bookmarked before it is owned. A failed save is shown instead of silently doing nothing, and the link, code and star controls have clearer styling.
- Public index results are title-verified for normal titles too. When TheRARBG answered with a popular page instead of the requested film, unrelated releases filled the stream list (issue #35); every distinctive word of the title must now appear in the release name.
- An Easynews source with no saved login no longer opens catalogue pages, and an upstream login error becomes a notice instead of a playable error URL.
- Cached provider status is read from the cache correctly, so a fresh answer is not re-requested and strictly cached rows are not dropped.
- Collection presets use the 16:9 backdrop for hero art and portrait tiles for portrait covers.
- Key reveal for the editor happens in one rate-limited request instead of one per service, with saved connection logins masked.
- Per-IP limits no longer trust a rotated X-Forwarded-For header, and the anonymous config-driven preview endpoint is gone.
- All new preset and source copy is translated in English and Spanish; the i18n check now scans copy tables in plain TypeScript modules.
