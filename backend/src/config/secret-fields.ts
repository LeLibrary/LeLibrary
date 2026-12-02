/* One credential-field registry for the whole app.
 *
 * Four hand-maintained lists used to decide which saved fields a browser may
 * see: the self-host config redactor, the key-reveal allowlist, the preview
 * draft scrubber and the settings-backup scrubber. They drifted (tvdbApiKey
 * and the Easynews fields were missing from some of them), which is how a
 * visitor-cookie endpoint could return a plaintext key. This module is the
 * canonical list; the frontend mirror is checked against it by a test.
 *
 * Dependency-free, erasable-syntax-only, like the other isomorphic helpers.
 */

const KEY_FIELDS = [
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

const REVEALABLE_KEY_FIELDS = new Set([
  'torboxApiKey', 'rdApiKey', 'adApiKey', 'pmApiKey', 'dlApiKey', 'ocApiKey',
  'tmdbApiKey', 'tvdbApiKey', 'omdbKey', 'mdblistKey', 'erdbToken', 'rpdbKey',
  'fanartKey', 'postersPlusUrl',
  'webdavUrl', 'webdavUser', 'altmountUrl', 'altmountApiKey', 'altmountUser',
  'nzbdavUrl', 'nzbdavApiKey', 'nzbdavUser', 'stremthruUrl', 'stremthruAuth',
]);

const SECRET_NAMES: readonly string[] = KEY_FIELDS;

function isSecretField(name: string): boolean {
  return SECRET_NAMES.includes(name);
}

function isRevealableField(name: string): boolean {
  return REVEALABLE_KEY_FIELDS.has(name);
}

// Fail closed: a future key field nobody remembered to register must not be
// handed to a visitor-cookie endpoint just because its name is new.
const KEY_LIKE = /(?:api)?key$|token$|secret|password|passw|credential|session|auth$/i;

function redactSecrets(value: any, keepSecrets = false): any {
  if (!value || typeof value !== 'object' || keepSecrets) return value;
  if (Array.isArray(value)) return value.map((entry) => redactSecrets(entry, keepSecrets));
  const out: Record<string, unknown> = {};
  for (const [field, inner] of Object.entries(value as Record<string, unknown>)) {
    if (isSecretField(field) || KEY_LIKE.test(field)) continue;
    out[field] = redactSecrets(inner, keepSecrets);
  }
  return out;
}

module.exports = { KEY_FIELDS, REVEALABLE_KEY_FIELDS, isSecretField, isRevealableField, redactSecrets };
