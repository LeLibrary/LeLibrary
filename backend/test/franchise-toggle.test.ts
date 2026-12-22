// @ts-nocheck
const { test } = require('node:test');
const assert = require('node:assert/strict');

const { franchiseCollectionsEnabled } = require('../src/catalog/collection-plan.ts');

const marker = (extra = {}) => ({
  id: 'native-franchise-collection',
  title: 'LeLibrary Movie Collections',
  enabled: true,
  order: 0,
  _nativeFranchiseCollection: true,
  source: { catalogId: 'torbox-collections', type: 'movie' },
  ...extra,
});

test('franchise toggle: legacy flag defaults on and explicit false turns it off', () => {
  assert.equal(franchiseCollectionsEnabled({}), true);
  assert.equal(franchiseCollectionsEnabled({ catalogFranchises: true }), true);
  assert.equal(franchiseCollectionsEnabled({ catalogFranchises: false }), false);
});

test('franchise toggle: a saved Home layout without the marker is off, even with a stale flag', () => {
  assert.equal(franchiseCollectionsEnabled({ collectionHomeRows: [] }), false);
  assert.equal(franchiseCollectionsEnabled({
    collectionHomeRows: [{ id: 'r1', enabled: true, source: { catalogId: 'torbox-movies', type: 'movie' } }],
  }), false);
  assert.equal(franchiseCollectionsEnabled({
    catalogFranchises: true,
    collectionHomeRows: [{ id: 'r1', enabled: true, source: { catalogId: 'torbox-movies', type: 'movie' } }],
  }), false);
});

test('franchise toggle: the marker (or old pseudo row) turns it on and beats a legacy false', () => {
  assert.equal(franchiseCollectionsEnabled({ collectionHomeRows: [marker()] }), true);
  assert.equal(franchiseCollectionsEnabled({ catalogFranchises: false, collectionHomeRows: [marker()] }), true);
  assert.equal(franchiseCollectionsEnabled({
    collectionHomeRows: [{ id: 'old', enabled: true, order: 0, source: { catalogId: 'torbox-collections', type: 'movie' } }],
  }), true);
  assert.equal(franchiseCollectionsEnabled({ collectionHomeRows: [marker({ enabled: false })] }), false);
});

test('franchise toggle: Settle In / Move In without a marker default off in their scope', () => {
  assert.equal(franchiseCollectionsEnabled({
    __configScope: { type: 'config', tier: 'partial', uuid: 'u1' },
  }), false);
  assert.equal(franchiseCollectionsEnabled({
    __configScope: { type: 'config', tier: 'full', uuid: 'u2' },
    catalogFranchises: false,
  }), false);
  assert.equal(franchiseCollectionsEnabled({
    __configScope: { type: 'config', tier: 'full', uuid: 'u3' },
    collectionHomeRows: [marker()],
  }), true);
  assert.equal(franchiseCollectionsEnabled({
    __configScope: { type: 'config', tier: 'quick', uuid: 'u4' },
  }), true);
});
