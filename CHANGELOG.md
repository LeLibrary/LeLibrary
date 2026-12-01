# Changelog

Notes for the current version. Every earlier version is on [GitHub Releases](https://github.com/LeLibrary/LeLibrary/releases).

## [6.2.5]

### Fixes

- The status page no longer reports a provider as down after a single missed probe. Each check is retried once immediately, and any provider needs two consecutive failures before it is shown as down. On 2026-12-01 a cold probe during a deploy turned Debrid-Link and YTS red while both answered fine seconds later.
