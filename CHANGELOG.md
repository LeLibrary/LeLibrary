# Changelog

Notes for the current version. Every earlier version is on [GitHub Releases](https://github.com/LeLibrary/LeLibrary/releases).

## [6.3.7]

### Fixes

- Saved stream filters no longer hide releases they cannot read. A release with no HDR tag now counts as SDR, so choosing SDR, HDR, Dolby Vision and HDR10 keeps ordinary 1080p episodes instead of dropping every one of them. This is what made TV shows look cloud-only while films partly worked (issue #38).
- Codec and audio filters recognise the common scene spellings, including H.264, H 264, x.264, x265, DDP5.1, EAC3 and AC3 5.1.
- Min and max size filters and the size sort now read the size that Torrentio, Comet and similar addons write in the result title.
- Choosing Everything no longer turns Cached only or Strictly cached off. Cached only is a separate choice and keeps working with any preset.
- Strictly cached now saves on both the Settle In and Move In pages, and Move In can edit and clear the codec, HDR and audio filters again. A narrowed Advanced filter is shown on the closed section, so it cannot silently filter results.
