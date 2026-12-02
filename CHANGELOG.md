# Changelog

Notes for the current version. Every earlier version is on [GitHub Releases](https://github.com/LeLibrary/LeLibrary/releases).

## [6.2.8]

### Fixes

- A title made of numbers or short words no longer pulls in unrelated releases. TheRARBG and the other public indexes match on individual tokens, so "12 12 12" answered with anything containing "12", including anime episodes. Those titles now only keep releases that carry the whole title.
- TheRARBG episode searches no longer send the year, which was what widened the match. Films still send it.
- Nyaa is only searched for anime. For a normal film or show it was answering with unrelated anime episodes.
- The Pirate Bay's "No results returned" placeholder is no longer listed as a stream.
