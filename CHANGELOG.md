# Changelog

Notes for the current version. Every earlier version is on [GitHub Releases](https://github.com/LeLibrary/LeLibrary/releases).

## [6.3.6]

### Fixes

- The Everything filter preset now also turns Cached only and Strictly cached off. It previously left those switches on, so a setup with Cached only saved kept dropping every not-yet-cached indexer result even on Everything (issue #38).
- Stream results log the dropped stage when external streams arrive but none are shown (fetched, after filters, after dedupe, after caps, with the applied filter object), so a report names the exact stage (issue #38).
