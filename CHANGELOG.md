# Changelog

Notes for the current version. Every earlier version is on [GitHub Releases](https://github.com/LeLibrary/LeLibrary/releases).

## [6.2.7]

### Fixes

- Debrid-Link web downloads now appear in the library. LeLibrary only read the Debrid-Link seedbox, so unlocked downloader links were never listed: they are read now, each as its own file, played from that provider's CDN link, and an expired link is renewed when you play it. If the downloader cannot be read, your torrents still load.
- New Debrid-Link web downloads trigger a library resync. The change check now looks at the downloader as well as the seedbox, so a fresh link does not wait for the normal sync.

### Improvements

- Library-id stream requests now log their result like discovery requests. A client showing no streams for a library title can now be traced from the server log.
