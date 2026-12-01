# Changelog

Notes for the current version. Every earlier version is on [GitHub Releases](https://github.com/LeLibrary/LeLibrary/releases).

## [6.2.2]

### Fixes

- Knaben returns episode results again. Knaben v2 answers nothing at all when the year sits in front of the episode tag ("Severance 2022 S01E02" returned 0 hits, "Severance S01E02" returned 5), so series searches now carry only the SxxEyy code; films keep the year.
