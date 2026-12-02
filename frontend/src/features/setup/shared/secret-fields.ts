// Mirror of backend/src/config/secret-fields.ts. Keep the two KEY_FIELDS
// literals identical: backend/test/secret-fields.test.ts compares them.
export const KEY_FIELDS = [
  'torboxApiKey', 'rdApiKey', 'adApiKey', 'pmApiKey', 'dlApiKey', 'ocApiKey',
  'mdblistKey', 'tmdbApiKey', 'tvdbApiKey', 'erdbToken', 'rpdbKey', 'omdbKey',
  'fanartKey', 'postersPlusUrl', 'customAddon1', 'customAddon2', 'customAddon3',
  'easynewsUser', 'easynewsPass',
  'indexer1url', 'indexer1key', 'indexer2url', 'indexer2key',
  'webdavUrl', 'webdavUser', 'webdavPassword',
  'altmountUrl', 'altmountApiKey', 'altmountUser', 'altmountPassword',
  'nzbdavUrl', 'nzbdavApiKey', 'nzbdavUser', 'nzbdavPassword',
  'stremthruUrl', 'stremthruAuth',
] as const;

const SECRET_NAMES: ReadonlySet<string> = new Set(KEY_FIELDS);

export function isSecretField(name: string): boolean {
  return SECRET_NAMES.has(name);
}
