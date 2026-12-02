// @ts-nocheck
// The setup-scoped diagnosis returns booleans and counts only: never a key
// value, never a push, never a raw browser config. All data here is synthetic.
const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { once } = require('node:events');
const { mountSetupRoutes } = require('../src/routes/setup.ts');
const { createEditSessionStore } = require('../src/setup/edit-sessions.ts');

const UUID = '123e4567-e89b-42d3-a456-426614174000';

async function startApp() {
  const row = {
    uuid: UUID, tier: 'full', name: 'synthetic', hasPassword: true,
    config: { homeOrder: ['trending', 'popular'], tmdbApiKey: 'synthetic-tmdb' },
    keys: { tmdbApiKey: 'synthetic-tmdb', torboxApiKey: 'synthetic-torbox' },
    secret: null,
  };
  const sessions = createEditSessionStore();
  const store = {
    resolveByUuid: async (id: string) => id === UUID ? row : null,
    toEngineConfig: () => ({ tmdbApiKey: 'synthetic-tmdb', homeOrder: ['trending', 'popular'] }),
  };
  const app = express();
  mountSetupRoutes(app, { getStore: async () => store, editSessions: sessions, identities: async () => ({}) });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    base: `http://127.0.0.1:${server.address().port}/api/setup/${UUID}`,
    sessions,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function diagnose(bearer?: string) {
  const app = await startApp();
  try {
    return await fetch(`${app.base}/diagnose`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
      body: JSON.stringify({}),
    });
  } finally {
    await app.close();
  }
}

test('diagnosis requires an edit session', async () => {
  const response = await diagnose();
  assert.equal(response.status, 401);
});

test('diagnosis reports counts and service names without key values', async () => {
  const app = await startApp();
  try {
    const token = app.sessions.issue(UUID).token;
    const response = await fetch(`${app.base}/diagnose`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({}),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const body = await response.json();
    assert.equal(body.manifestReachable, true);
    assert.equal(typeof body.catalogues, 'number');
    assert.equal(body.homeRows, 2);
    assert.deepEqual(body.keyServices, ['tmdbApiKey', 'torboxApiKey']);
    assert.equal(body.tmdbKeyPresent, true);
    assert.equal(body.providerKeysPresent, true);
    const text = JSON.stringify(body);
    assert.equal(text.includes('synthetic-tmdb'), false);
    assert.equal(text.includes('synthetic-torbox'), false);
  } finally {
    await app.close();
  }
});
