# Changelog

Notes for the current version. Every earlier version is on [GitHub Releases](https://github.com/LeLibrary/LeLibrary/releases).

## [6.2.6]

### Improvements

- The finish page now says that the install link has to keep /manifest.json. Clients that ask for a manifest URL, StreamUp among them, reject the setup address without it, because they fetch the value expecting JSON.
