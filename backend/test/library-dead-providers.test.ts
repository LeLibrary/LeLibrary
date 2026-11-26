// @ts-nocheck
// Opt-in integration test (LIBRARY_TEST_DATABASE_URL, like library-store):
// rows from a parked provider are hidden from the Library tab's items,
// totals and glance stats, while the other provider's rows stay visible.
const test = require('node:test');
const assert = require('node:assert');

const TEST_DB = process.env.LIBRARY_TEST_DATABASE_URL;

test('excluded providers are cleaned, never interpolated', () => {
  const review = require('../src/library/review.ts');
  assert.deepEqual(review.cleanExcludedProviders(['torbox', 'TORBOX ', 'bogus', 'rd-movies']), ['torbox']);
  assert.deepEqual(review.cleanExcludedProviders('realdebrid, alldebrid , x'), ['realdebrid', 'alldebrid']);
  assert.deepEqual(review.cleanExcludedProviders(undefined), []);
  assert.deepEqual(review.cleanExcludedProviders(null), []);
  // A quote-breakout attempt is dropped, not quoted into SQL.
  assert.deepEqual(review.cleanExcludedProviders(["torbox' OR '1'='1"]), []);
  assert.deepEqual(review.cleanExcludedProviders(42), []);
});

test('parked providers are excluded from library items and stats', { skip: !TEST_DB && 'LIBRARY_TEST_DATABASE_URL not set' }, async (t) => {
  process.env.DATABASE_URL = TEST_DB;
  const db = require('../src/library/db.ts');
  const store = require('../src/library/store.ts');
  const review = require('../src/library/review.ts');
  const { buildRecord, sourceIdOf } = require('../src/library/diff.ts');

  await db.ensureSchema();
  const pool = db.getPool();
  const scopeId = `test_dead_${Date.now().toString(36)}`;
  t.after(async () => {
    await pool.query('DELETE FROM lib_items WHERE scope_id = $1', [scopeId]).catch(() => {});
    await db.close();
    require('../src/runtime/cache.ts').getRedisClient()?.disconnect();
  });

  const item = (source, id, tmdbId) => ({
    source, id, tmdbId, name: `Movie.${source}.${id}.2020.1080p`, size: 1000,
    created_at: '2026-01-01T00:00:00Z', download_finished: true,
    files: [{ id: 1, name: `Movie.${source}.${id}.2020.1080p.mkv`, size: 1000 }],
  });
  const records = (items) => items.map((it) => ({ ...buildRecord(it, sourceIdOf(it)), tmdb_id: it.tmdbId }));
  const torbox = [item('torrent', 101, 1001), item('torrent', 102, 1002)];
  const realdebrid = [item('realdebrid', 201, 2001), item('realdebrid', 202, 2002)];
  await store.reconcile(scopeId, records([...torbox, ...realdebrid]));
  await pool.query(
    `UPDATE lib_items SET match_status = 'matched', media_type = 'movie' WHERE scope_id = $1`,
    [scopeId],
  );

  const all = await review.items(scopeId, { view: 'matched' });
  assert.equal(all.total, 4);
  const hidden = await review.items(scopeId, { view: 'matched', excludeProviders: ['torbox', 'bogus'] });
  assert.equal(hidden.total, 2, 'TorBox rows are hidden, unknown ids ignored');
  assert.ok(hidden.items.every((row) => row.provider === 'realdebrid'));
  // Case and whitespace are cleaned, not interpolated.
  const messy = await review.items(scopeId, { view: 'matched', excludeProviders: ['  TORBOX '] });
  assert.equal(messy.total, 2);

  const full = await review.stats(scopeId);
  assert.equal(full.titles, 4);
  const filtered = await review.stats(scopeId, { excludeProviders: ['torbox'] });
  assert.equal(filtered.titles, 2, 'glance stats hide the parked provider too');
  assert.equal(filtered.films, 2);
});
