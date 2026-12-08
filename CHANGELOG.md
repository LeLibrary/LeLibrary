# Changelog

Notes for the current version. Every earlier version is on [GitHub Releases](https://github.com/LeLibrary/LeLibrary/releases).

## [6.3.1]

### Fixes

- Saved stream filters now read the release name from the addon's title line when the addon leaves `behaviorHints.filename` empty. Torrentio and Comet put the release there, so a quality, resolution, source, codec, HDR or audio filter no longer drops every external result and leaves only the cloud copy (issue #38).
