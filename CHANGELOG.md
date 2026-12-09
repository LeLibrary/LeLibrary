# Changelog

Notes for the current version. Every earlier version is on [GitHub Releases](https://github.com/LeLibrary/LeLibrary/releases).

## [6.3.5]

### Fixes

- Choosing Everything in the filters now really clears old saved filter values. A legacy saved filter object could survive the save (its min/max quality, exclusions, sizes and cached-only keys have no modern replacement), so it kept dropping every external TV result even though the editor showed Everything. Modern filter fields now win over the legacy object as a whole, and saving filters clears the legacy object. Movies showing only one result were the same stale filter set (issue #38).
