# Changelog

Notes for the current version. Every earlier version is on [GitHub Releases](https://github.com/LeLibrary/LeLibrary/releases).

## [6.2.0]

### Fixes

- External streams no longer disappear when the owned-library lookup fails. A Real-Debrid "Unexpected response format from /torrents" failure used to abort the whole stream request, so only cloud copies showed. The owned lookup now falls back to no owned rows instead of throwing, and Torrentio, Comet and the rest still run.
- Knaben search returns matching releases again. Its v1 scored search answered unrelated software rows for every query; results now come from Knaben v2 with a media category, so a film returns its releases and a series episode returns its episode.
- Strictly cached hides sources that never report a cache status (Knaben, indexer boxes). That is the switch working as designed: with only those sources on, the list is empty. Keep it off and use Cached only to keep Knaben results alongside cached-only community addons.

### Improvements

- The Stream sources sheet is rebuilt around one Your priority list: cloud copies first, then the enabled sources in the shown order with up, down and off controls. Every source is simply on or off on its own card, Knaben included. The Search built-in indexers master switch and the All/On tabs are gone.
