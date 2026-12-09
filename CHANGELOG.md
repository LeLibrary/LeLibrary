# Changelog

Notes for the current version. Every earlier version is on [GitHub Releases](https://github.com/LeLibrary/LeLibrary/releases).

## [6.3.2]

### Fixes

- The long-lived in-memory caches now have size limits: TMDB metadata, TV and season details, match and OMDb results, collection details and the owned-episode index. They kept 24-hour entries without a cap, so a busy hosted instance grew to the 2 GB heap limit and restarted every few minutes. The resource log now reports cache sizes.
- A source that only misses the selected Search time limit no longer enters the shared source health and cools down for two minutes. That false cooldown could leave only the cloud copy for users on Fast 3s. Stream logs now include the configured source ids.
