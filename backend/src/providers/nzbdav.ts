'use strict';
// NZBDav: a Usenet streaming server. Its WebDAV endpoint exposes finished
// releases under /content. LeLibrary indexes that tree and streams playback
// through itself, like AltMount and our own WebDAV source.
//
// Fields: nzbdavUrl, nzbdavApiKey, nzbdavUser, nzbdavPassword. The API key is
// the one in NZBDav's SABnzbd settings; WebDAV has its own username and
// password (the WebDAV tab). Active only when all four are present.

const { makeDavService } = require('./dav-service.ts');

const service = makeDavService({
  source: 'nzbdav',
  idPrefix: 'nz',
  urlField: 'nzbdavUrl',
  apiKeyField: 'nzbdavApiKey',
  userField: 'nzbdavUser',
  passwordField: 'nzbdavPassword',
  pathSuffix: '/content',
});

export interface NzbDavApi {
  connection: any;
  enabled: any;
  listNzbDavLibrary: any;
  verifyNzbDav: any;
  probeNzbDav: any;
  proxyNzbDavFile: any;
  getNzbDavFiles: any;
}

module.exports = {
  connection: service.connection,
  enabled: service.enabled,
  listNzbDavLibrary: service.list,
  verifyNzbDav: service.verify,
  probeNzbDav: service.probe,
  proxyNzbDavFile: service.proxy,
  getNzbDavFiles: service.files,
} satisfies NzbDavApi;
