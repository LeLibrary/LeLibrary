# Changelog

Notes for the current version. Every earlier version is on [GitHub Releases](https://github.com/LeLibrary/LeLibrary/releases).

## [6.3.3]

### Fixes

- The hosted franchise collection cache is capped at 10 libraries by default and now reports total collection and saga entries. The previous minimum kept 100 full library projections, which was the largest remaining heap holder after 6.3.2.
- Hosted Node starts with `--expose-gc`, and the resource monitor collects when the heap passes 1.2 GB, so metadata garbage is reclaimed before the 2 GB V8 limit. The TMDB and collection cache defaults are lower too.
