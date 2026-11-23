import { describe, expect, it } from 'vitest';
import { davServiceFields, davServiceRemoval } from '@/features/setup/shared/dav-service-card';
import type { SetupKeysDraft } from '@/features/setup/shared/config-contract';

describe('Usenet service fields', () => {
  it('asks AltMount and NZBDav for the API key and the WebDAV login', () => {
    const keys: SetupKeysDraft = {
      altmountUrl: 'http://altmount:8080', altmountApiKey: 'sab', altmountUser: 'dav', altmountPassword: 'pw',
      nzbdavUrl: 'http://nzbdav:3000', nzbdavApiKey: 'nz', nzbdavUser: 'dav', nzbdavPassword: 'pw',
    };
    expect(davServiceFields('altmount', keys)).toEqual({ url: 'http://altmount:8080', apiKey: 'sab', user: 'dav', password: 'pw' });
    expect(davServiceFields('nzbdav', keys)).toEqual({ url: 'http://nzbdav:3000', apiKey: 'nz', user: 'dav', password: 'pw' });
  });

  it('asks StremThru for one auth token, not a WebDAV login', () => {
    const keys: SetupKeysDraft = { stremthruUrl: 'http://stremthru:8080', stremthruAuth: 'user:pass' };
    expect(davServiceFields('stremthru', keys)).toEqual({ url: 'http://stremthru:8080', auth: 'user:pass' });
  });

  it('removing a service clears every field it owns', () => {
    const keys: SetupKeysDraft = {
      altmountUrl: 'http://altmount:8080', altmountApiKey: 'sab', altmountUser: 'dav', altmountPassword: 'pw',
      stremthruUrl: 'http://stremthru:8080', stremthruAuth: 'user:pass',
    };
    const removed = davServiceRemoval('altmount', keys, ['altmountUrl', 'altmountPassword']);
    expect(removed.next).toEqual({ stremthruUrl: 'http://stremthru:8080', stremthruAuth: 'user:pass' });
    expect(removed.clear).toEqual(['altmountUrl', 'altmountPassword']);
  });
});
