# Changelog

Notes for the current version. Every earlier version is on [GitHub Releases](https://github.com/LeLibrary/LeLibrary/releases).

## [6.2.1]

### Fixes

- Strictly cached no longer hides every Torrentio, Meteor, Jackettio and AIOStreams row. Those addons write the cache state in their name line ("[PM+] " cached, "[PM download] " not), which was never read, so with Strict on the list could come back empty even though the sources were answering.
- "Not Cached" no longer counts as cached. The uncached markers are checked first, so the word inside them cannot win.
- Cached only and Strictly cached now work on the sources LeLibrary searches itself. Knaben, the public indexes and your own indexer boxes used to report no cache state at all, so Strict hid them; LeLibrary now asks your debrid provider in one batch (TorBox, Real-Debrid and Premiumize) and marks each result cached or not. AllDebrid, Debrid-Link and Offcloud have no batch check, so their rows stay unknown.

### Improvements

- Knaben is listed with the other public indexes in Stream sources. There is no separate built-in search section or master switch any more: every source is just a source.
- Streams has a new "Return as soon as your cloud copy is ready" option, built for autoplay. The list goes out the moment your owned copy is found, with only the extra sources that answered by then, so a slow site can never delay it. Off by default; with it on you may see fewer extra sources.
