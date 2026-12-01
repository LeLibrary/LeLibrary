# Changelog

Notes for the current version. Every earlier version is on [GitHub Releases](https://github.com/LeLibrary/LeLibrary/releases).

## [6.1.0]

### New

- **A stream marketplace, built in.** The Streams box now opens a marketplace: switch sources on or off, order them, and connect your own indexers, all on cards with their own logos. Built-in search covers KNABEN, The Pirate Bay, TheRARBG, YTS, LimeTorrents, BitTorrent DHT, TorrentDownloads and Nyaa, and every result still resolves through your own debrid account after you pick it. Playback stays a direct redirect to your provider, and nothing streams through LeLibrary.
- **Your own indexer boxes.** If you run Jackett, Prowlarr, NZBHydra or any Torznab or Newznab endpoint, connect it from the marketplace and it joins the same source list in your order. Each box has two search options: "Search lower priorities only as a fallback" (only query it when nothing above it answered) and "Hide repeated releases" (drop a release that already came from a higher-priority source). The address and API key stay sealed and are never shown again. Boxes on your home network work when you self-host with `CUSTOM_ADDONS_ALLOW_PRIVATE=on`.
- **Search built-in indexers** is now a switch in the marketplace, on by default: turn it off and only your community addons and your own indexer boxes are searched.
- Streams, Custom streams and Formatting are now separate jobs: Streams opens the marketplace, Custom streams holds your own direct links, and the library playback filters (resolutions, qualities, files) live under Formatting with the badge packs and display style.
- **Search time limit.** The Streams box now offers Fast 3s, Balanced and Thorough 10s. Your owned copy always shows first; extra sources get the chosen time to answer before the list shows what arrived. Balanced is the current behaviour. Nothing streams through LeLibrary either way: playback stays a direct redirect to your provider.
- **Preferred groups.** Release groups you trust lead each source list, and your owned copy still comes first overall. Build the list from the common groups the picker suggests (FLUX, ETHEL, NTb, KOGi, playWEB, Kitsune, Vyndros, QxR, SubsPlease and more) or type any group yourself; each one shows as a numbered chip you can reorder or remove.
- **Max per resolution.** A dropdown for each quality (4K, 1080p, 720p, Other) caps how many external results to keep, from Unlimited up to 10. Owned copies are never capped.

- **Folder artwork library.** The folder editor now has **Our images** and **Custom URL**. Our images opens the bundled gallery of every Quick Pack folder cover and hero plus the Hub art, with search and a pack filter; picking one sets both the cover and the hero. Custom URL keeps the separate fields for your own links.
- **Jellyfin, four provider plugins.** The Jellyfin card now points at the separate LeLibrary TB, RD, AD and PM plugins, each with your own provider API key and no LeLibrary account, setup link or backend. It needs Jellyfin 12.4 or newer. The old LeLibrary-connected plugin stays available for existing installs.
- **Debrid-Link** is a new provider. Paste its private API key from debrid-link.com/webapp/apikey and every finished torrent in its seedbox becomes My Movies or My Series, with the same matching, fixes, collections and Home rows as the other providers. Playback uses Debrid-Link's own CDN link, and its provider badge and catalogue prefix (`dl-`) follow the rest of the setup. Torrentio and Comet receive the key for Trending and Popular streams, and a Knaben result can be resolved through Debrid-Link's seedbox after you pick it.
- **Nuvio Builtin Usenet** mode: choose it under Services and create a setup with only a TMDB key. **Move In** adds a **LeLibrary Specials** collection with tt IDs (New Releases, Top Rated, Genres, By Decade, World Cinema, Family Friendly and Favourites) as a normal, editable collection card and pushes it to Nuvio with the rest; Quick Look and Settle In serve the discovery rows and point to Move In, because only that tier publishes collections. Nuvio does the indexer search and NNTP playback on the device. No library rows, no debrid key, no video through LeLibrary. Requires **Nuvio 1.2.0-beta.4 or newer**. Favourites are filled from the setup's starred TMDB titles instead of a library.
- **Offcloud** is a new provider. Paste the API key from your Offcloud account and its cloud history becomes My Movies or My Series: finished torrents, magnets and hoster links, with playback through Offcloud's own delivery links. Torrentio and Comet receive the key for Trending and Popular streams, and a picked Knaben result resolves through Offcloud's instant cache or the account cloud. Offcloud has no public status page, so the status page checks its API instead.
- **AltMount, NZBDav and StremThru Newz** are new Usenet streaming services, each with its own tile under Services. LeLibrary reads their WebDAV library and streams playback through itself, so the server stays private. The WebDAV share login is enough; the service's own SABnzbd API key is optional and only used for its stream search.
- Your own **WebDAV** server no longer needs `WEBDAV_SOURCE=on`. Only LAN addresses need `WEBDAV_ALLOW_PRIVATE=on`.
- The Services section is now one tile per service, each opening a sheet in the service's own colour with its logo, fields named after that service, a support badge (Debrid, Usenet, Debrid + Usenet, Library) and a create-an-account link where one exists. Quick Look uses the same one-step-at-a-time accordion cards as Settle In.
- Favourites: pick films and shows from your own library on the Setup page, and they appear in a new Favourites folder in the LeLibrary Hub with its own cover and animated tile. Only titles you actually have are ever shown, so a favourite you later delete from your library simply drops out.
- The Releases page can now show what you already hold. Open your setup page, make a short code under Favourites, type it on Releases once, and each title tells you whether it is in your library and how much of a series you have ("seasons 1 and 2 complete, season 3 has 4 of 10"), with a star for the ones you want to keep. The code is single use, expire in ten minutes, and the browser can be unlinked from your setup page at any time.
- The LeLibrary Hub has an Anime folder, with a cover and animated tile drawn in the same style as the rest of the Hub art. It holds the same titles as your My Anime row, so an episode you started there is the same episode here.
- Hubs saved before it was added get the new folder on their next push, placed after Shows. Turn Hide anime on and the folder is left out with the rest of your anime.

### Fixes

- A new setup created without a Nuvio login now shows the Nuvio sign-in on its Ready page, so Push to Nuvio works without reopening the setup.
- Favourites in the Hub load normally on a debrid setup; they no longer fail on setups that do not use Nuvio Builtin Usenet.
- The KNABEN tile no longer renders as a blank white square in the setup streams list.
- Setup pages load faster: a missing script file now answers not-found instead of the HTML page (a stale hash after a deploy used to make the browser download and retry a page as JavaScript), and Favourites only loads when you open it.
- A new Strictly cached switch sits next to Cached only: it also hides results from sources that never report a cache status (marked-uncached rows were already hidden; unknown ones used to pass through). Off by default, since strict would hide those sources entirely.

- Titles behind a release tag and an emoji prefix no longer keep the emoji (`[COMET] ... Undertone...` now searches `Undertone`), `S01.E02` episode markers are read as season 1 episode 2, and a trailing `Season 01` label is dropped from a series title. Failed rows are re-checked automatically after this parser change.
- A low-vote same-year namesake (often a festival short) no longer wins over the feature with ten times the votes a year later. Existing matched libraries are re-checked once against the new rule.
- Library rows for AltMount and the other new services now appear in the manifest after saving a setup; a key added in Services is no longer invisible to the catalogue.
- A Nuvio push writes only the selected profile, acknowledges a profile that is already open (switch profile or restart the app), reads the Home order back once, and writes the settings blob once per push.
- Saved collection folders follow the active provider: a Hub built while TorBox was connected now points at `am-` / `dl-` / the new provider's rows instead of failing to resolve. The fixed collections rows are never treated as provider prefixes.
- Hide Anime strips the Hub's Anime folder instead of dropping the whole LeLibrary collection.
- A tiered setup with no saved Home layout keeps My Movies visible; only an explicitly saved empty layout hides it.
- A dead debrid key now fails fast locally instead of being asked again for every title, stream and search. A 401 or an explicit invalid-key answer parks it at once; a bare 403 needs two strikes within 24 hours because provider outages also return 403.
- The Library tab hides a parked provider's rows instead of showing a stale library as if it were live. When every indexed provider is parked, the page says "Cannot show what's in the library" and names the unreachable provider; healthy providers keep showing.
- Service error text no longer mentions internal protocol names (SABnzbd, WebDAV) in the Usenet service forms, and each field is named after the service.
- A removed service key no longer asks to be removed again.
- A mirrored WebDAV server is read once, and one unreadable folder no longer empties the whole library.
- The Posters section key field now shows its provider link, and the TorBox and Debrid-Link links use the operator referral.
- Rows you add to Your Home from another addon now say that addon's name (or its site), never its raw manifest id, in the Home rows list and in folder sources.
- A Nuvio push now reads the Home order back once and re-applies it if a Nuvio device wrote its own order while the push was running, so the order you set in LeLibrary sticks.
- After a Nuvio push, the setup pages say that a Nuvio which is already open has to be restarted (or the profile switched) before it shows the new Home order.
- Pokemon packs that number whole eras as one season now match by episode title, including Pokemon Horizons packs numbered S20, instead of landing on another Pokemon series.
- Prevented some anime titles from being matched to unrelated shows when an exact anime title is available.
- Improved matching for accented and foreign-language titles, including Pokemon, reducing incorrect matches to similarly named shows.
- Pokemon releases with no episode title in the name (RESTORE, RETRY and whole-season packs) now match the right series instead of failing. Packs numbered S20 are matched to Pokemon Horizons, the others to the main Pokemon series, using the episode numbers in the release name. Three-digit episode numbers such as `S19E049` are now read correctly instead of being cut to `S19E04`.
- Fixed several releases that would not match at all: Monster season 4 packs named after Abby Borden (now matched to the Lizzie Borden season), S00E01 making-of specials (now matched as films), and Top Boy packs numbered S04 or S05 (now matched to the 2019 series with the correct season). The titles of the files inside a pack are used to confirm these matches where the release name alone is not enough.
- After these matching changes, your library is re-checked once automatically. Matches you fixed yourself are kept, and a re-check that finds nothing better never replaces a working match.
- Premiumize library scans now keep the previous library if the provider cannot return a complete listing, instead of treating a failed or partial scan as an empty library.
- Nuvio collection updates wait longer after an authentication failure and retry later, reducing repeated failures while allowing recovery.

### Improvements

- Quick Look is back to one full page: every section is stacked in order and the step tabs jump to a section instead of showing one step at a time. **Library options** is its own card again, outside Formatting.
- Quick Look now offers the same **Use Main Metadata** switch as Settle In and Move In, inside Library options. It writes the same IMDb-id mode, and the chip row shows whether it is on before you open the card.
- The privacy policy now lists Debrid-Link, Offcloud and the AltMount, NZBDav, StremThru Newz and WebDAV connections, with their data flow.
- The home page lists Debrid-Link, Offcloud, AltMount, NZBDav, StremThru Newz and WebDAV as supported sources. The status page marks the self-hosted Usenet and WebDAV sources as supported but local, and Debrid-Link's card links to its own status page.
- New WebDAV and Usenet files are noticed in about half a minute while the library is in use, by reading the folder list only and re-reading a folder only when it is new or has moved.
- An optional service API key no longer makes a working library look unconfigured.
- The status page monitors Debrid-Link alongside the other debrid services.
- A WebDAV library (a NAS, or zurg and other Usenet servers) now notices new files in about half a minute while you are using it, instead of waiting for a full scan. Only the folder that changed is read, and an unchanged library is not read at all.
- Added privacy-safe resource diagnostics to help identify memory pressure and background workload problems.
