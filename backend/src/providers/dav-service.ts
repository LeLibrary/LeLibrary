'use strict';
// Shared adapter for the WebDAV-backed Usenet services (AltMount, NZBDav,
// StremThru Newz).
//
// All three mount their finished releases as a WebDAV tree, so the library
// read, change probe, connection check and playback proxy are the same code as
// our own WebDAV source. Their credentials differ:
//
//   AltMount / NZBDav: address + SABnzbd API key + WebDAV username/password
//   StremThru Newz:    address + STREMTHRU_AUTH token ("user:password", or
//                      the same string base64-encoded)
//
// Playback streams through this LeLibrary server (the WebDAV password never
// reaches the player), exactly like the WebDAV source. Nothing is logged:
// address, login, folder and file names stay out of logs.

const {
  davConnectionFrom, listDavLibrary, verifyDav, probeDav, proxyDavFile,
} = require('./webdav.ts');

export interface DavServiceSpec {
  source: string;
  idPrefix: string;
  urlField: string;
  // The folder that holds the tool's finished releases, relative to the
  // server root (AltMount: /webdav/complete, NZBDav: /content,
  // StremThru: /v0/webdav/newz).
  pathSuffix: string;
  // SABnzbd API key (AltMount/NZBDav). It does not authenticate WebDAV, but
  // the setup matches the tool's own configuration and is kept for playback.
  apiKeyField?: string;
  userField?: string;
  passwordField?: string;
  // A single "user:password" token (StremThru's STREMTHRU_AUTH), optionally
  // base64-encoded.
  authField?: string;
}

function badUrl(source: string): Error & { code: string } {
  return Object.assign(new Error(`${source} bad-url`), { code: 'bad-url' });
}

// STREMTHRU_AUTH is "username:password", optionally base64-encoded. Returns
// null when no usable pair is present.
function parseAuthToken(raw: any): { user: string; password: string } | null {
  let text = String(raw || '').trim();
  if (!text) return null;
  if (!text.includes(':')) {
    try { text = Buffer.from(text, 'base64').toString('utf8').trim(); } catch { return null; }
  }
  const at = text.indexOf(':');
  if (at <= 0) return null;
  return { user: text.slice(0, at), password: text.slice(at + 1) };
}

function makeDavService(spec: DavServiceSpec) {
  function credentialsFrom(values: any): { user: string; password: string } | null {
    if (spec.authField) return parseAuthToken(values && values[spec.authField]);
    const user = String((values && values[spec.userField as string]) || '');
    const password = String((values && values[spec.passwordField as string]) || '');
    return user && password ? { user, password } : null;
  }

  // A service needs all of its own fields. An address alone is not a
  // configured service, and neither is a login without its password.
  const connection = (config: any) => {
    const url = config && config[spec.urlField];
    if (!String(url || '').trim()) return null;
    if (spec.apiKeyField && !String((config && config[spec.apiKeyField]) || '').trim()) return null;
    const credentials = credentialsFrom(config);
    if (!credentials) return null;
    return davConnectionFrom(url, credentials.user, credentials.password, spec.pathSuffix);
  };

  return {
    spec,
    connection,
    enabled: (config: any) => Boolean(connection(config)),
    async list(config: any, opts: { fresh?: boolean; deps?: any } = {}) {
      const conn = connection(config);
      if (!conn) throw badUrl(spec.source);
      return listDavLibrary(conn, { ...opts, source: spec.source, idPrefix: spec.idPrefix });
    },
    async verify(values: any = {}, deps: any = {}) {
      const url = String(values.url || '').trim();
      if (!url) return { valid: false, error: 'bad-url' };
      if (spec.apiKeyField && !String(values.apiKey || '').trim()) return { valid: false, error: 'bad-key' };
      // The modal sends generic names (url/user/password/apiKey/auth); map
      // them onto this service's fields so one connection rule serves both.
      const config: any = { [spec.urlField]: url };
      if (spec.apiKeyField) config[spec.apiKeyField] = values.apiKey;
      if (spec.authField) config[spec.authField] = values.auth;
      if (spec.userField) config[spec.userField] = values.user;
      if (spec.passwordField) config[spec.passwordField] = values.password;
      const conn = connection(config);
      if (!conn) return { valid: false, error: 'bad-url' };
      return verifyDav(conn, deps);
    },
    async probe(config: any, deps: any = {}) {
      const conn = connection(config);
      if (!conn) return null;
      return probeDav(conn, deps);
    },
    async proxy(req: any, res: any, config: any, ref: string) {
      return proxyDavFile(req, res, connection(config), ref);
    },
    files(_config: any, item: any) {
      return Array.isArray(item && item.files) ? item.files : [];
    },
  };
}

module.exports = { makeDavService, parseAuthToken };
