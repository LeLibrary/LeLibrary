# Changelog

Notes for the current version. Every earlier version is on [GitHub Releases](https://github.com/LeLibrary/LeLibrary/releases).

## [6.2.4]

### Fixes

- The status page no longer turns red because a public index missed one probe. A third-party source (Knaben, The Pirate Bay, YTS, Torrentio and the rest) is asked again before it is shown as down, and it can take the page to Degraded at most. Only LeLibrary's own components and your debrid providers can mark the service as down.
