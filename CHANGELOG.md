# Changelog

Notes for the current version. Every earlier version is on [GitHub Releases](https://github.com/LeLibrary/LeLibrary/releases).

## [6.2.3]

### Fixes

- The status page no longer shows the whole service as down because of one unusable source. A source listed in STREAM_ADDONS_UNAVAILABLE is not probed or listed at all, since this instance does not offer it.
- BitTorrent DHT is blocked on the hosted instance. btdig.com refuses connections from the server's network (the front page and the search endpoint both fail), so it could never return results there and only showed as down. Self-hosted installs keep it, since a home connection usually reaches it.
