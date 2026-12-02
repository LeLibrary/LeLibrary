// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const secretFields = require('../src/config/secret-fields.ts');

function fieldsFromSource(relativeFile) {
  const text = fs.readFileSync(path.join(__dirname, '..', relativeFile), 'utf8');
  const block = text.match(/KEY_FIELDS\s*=\s*\[([\s\S]*?)\]/);
  assert.ok(block, `${relativeFile} must declare KEY_FIELDS as a literal array`);
  return [...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

const DRAFT_KEY_FIELDS = [
  'torboxApiKey', 'rdApiKey', 'adApiKey', 'pmApiKey', 'dlApiKey', 'ocApiKey',
  'mdblistKey', 'tmdbApiKey', 'tvdbApiKey', 'erdbToken', 'rpdbKey', 'omdbKey',
  'fanartKey', 'postersPlusUrl', 'customAddon1', 'customAddon2', 'customAddon3',
  'easynewsUser', 'easynewsPass',
  'indexer1url', 'indexer1key', 'indexer2url', 'indexer2key',
  'webdavUrl', 'webdavUser', 'webdavPassword',
  'altmountUrl', 'altmountApiKey', 'altmountUser', 'altmountPassword',
  'nzbdavUrl', 'nzbdavApiKey', 'nzbdavUser', 'nzbdavPassword',
  'stremthruUrl', 'stremthruAuth',
];

test('the registry covers every key-shaped field in SetupKeysDraft', () => {
  for (const field of DRAFT_KEY_FIELDS) {
    assert.equal(secretFields.isSecretField(field), true, `${field} is not registered as secret`);
    assert.equal(secretFields.KEY_FIELDS.includes(field), true, `${field} is not in KEY_FIELDS`);
  }
});

test('Easynews credentials are secret but never revealable', () => {
  assert.equal(secretFields.isSecretField('easynewsUser'), true);
  assert.equal(secretFields.isSecretField('easynewsPass'), true);
  assert.equal(secretFields.REVEALABLE_KEY_FIELDS.has('easynewsUser'), false);
  assert.equal(secretFields.REVEALABLE_KEY_FIELDS.has('easynewsPass'), false);
});

test('visitor redaction strips unregistered key-like names too', () => {
  const config = secretFields.redactSecrets({
    fooApiKey: 'synthetic-1', newServiceToken: 'synthetic-2', stremthruAuth: 'synthetic-3',
    safeName: 'kept', nested: { otherKey: 'synthetic-4', homeOrder: [] },
  });
  assert.deepEqual(config, { safeName: 'kept', nested: { homeOrder: [] } });
  assert.deepEqual(secretFields.redactSecrets({ tmdbApiKey: 'synthetic' }, true), { tmdbApiKey: 'synthetic' });
});

test('frontend and backend share one credential list', () => {
  const backend = fieldsFromSource('src/config/secret-fields.ts');
  const frontend = fieldsFromSource('../frontend/src/features/setup/shared/secret-fields.ts');
  assert.deepEqual([...backend].sort(), [...frontend].sort());
});
