# Changelog

Notes for the current version. Every earlier version is on [GitHub Releases](https://github.com/LeLibrary/LeLibrary/releases).

## [6.3.8]

### Fixes

- Opening a search or discovery title you do not own no longer makes the server scan your whole cloud library first. The owned-copy check now answers immediately when the title is not in your library. On a large library that step took almost nine seconds before the stream list could even start.
- The in-memory cache no longer holds whole catalog pages and series metadata without a byte limit. That was the cause of the repeated restarts and the slow patches on the hosted instance. It now stays inside a fixed budget, with large values served from the cache database instead.
- New episodes and new downloads appear in series pages and stream lists as soon as the library syncs, instead of waiting for a previously cached metadata or stream response.
- The 360p and 240p resolution filters now match releases. They were offered in the setup screen but never detected.
