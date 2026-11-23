'use strict';
// StremThru Newz: StremThru's Usenet side. It exposes the finished newz over
// WebDAV at /v0/webdav/newz with the STREMTHRU_AUTH credentials, so LeLibrary
// reads it like the other Usenet services and streams playback through itself.
//
// Fields: stremthruUrl, stremthruAuth (the STREMTHRU_AUTH token, "user:password"
// or the same string base64-encoded). Active only when both are present. Needs
// StremThru's `newz` and `vault` features enabled.

const { makeDavService } = require('./dav-service.ts');

const service = makeDavService({
  source: 'stremthru',
  idPrefix: 'st',
  urlField: 'stremthruUrl',
  authField: 'stremthruAuth',
  pathSuffix: '/v0/webdav/newz',
});

export interface StremThruApi {
  connection: any;
  enabled: any;
  listStremThruLibrary: any;
  verifyStremThru: any;
  probeStremThru: any;
  proxyStremThruFile: any;
  getStremThruFiles: any;
}

module.exports = {
  connection: service.connection,
  enabled: service.enabled,
  listStremThruLibrary: service.list,
  verifyStremThru: service.verify,
  probeStremThru: service.probe,
  proxyStremThruFile: service.proxy,
  getStremThruFiles: service.files,
} satisfies StremThruApi;
