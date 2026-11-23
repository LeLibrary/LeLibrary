'use strict';
// AltMount: a Usenet streaming server. Sonarr/Radarr send it NZBs, it serves
// the finished releases over WebDAV under /webdav (older/newer builds nest
// them one level down in /webdav/complete; the crawler reads whichever is
// there). LeLibrary reads that tree as a library and streams playback through
// itself, so the login never reaches the player and no public URL is needed.
//
// Fields: altmountUrl, altmountApiKey, altmountUser, altmountPassword. The
// API key is the SABnzbd key from AltMount's settings (AIOStreams asks for the
// same); WebDAV has its own username and password. Active only when all four
// are present.

const { makeDavService } = require('./dav-service.ts');

const service = makeDavService({
  source: 'altmount',
  idPrefix: 'am',
  urlField: 'altmountUrl',
  apiKeyField: 'altmountApiKey',
  userField: 'altmountUser',
  passwordField: 'altmountPassword',
  // The share root. AltMount builds that put releases under /complete still
  // work: the crawler treats `complete` as one more category.
  pathSuffix: '/webdav',
});

export interface AltMountApi {
  connection: any;
  enabled: any;
  listAltMountLibrary: any;
  verifyAltMount: any;
  probeAltMount: any;
  proxyAltMountFile: any;
  getAltMountFiles: any;
}

module.exports = {
  connection: service.connection,
  enabled: service.enabled,
  listAltMountLibrary: service.list,
  verifyAltMount: service.verify,
  probeAltMount: service.probe,
  proxyAltMountFile: service.proxy,
  getAltMountFiles: service.files,
} satisfies AltMountApi;
