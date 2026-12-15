// @ts-nocheck
'use strict';
// Personal shelves (6.4): Recommended Movies/Series and New Episodes. Pure
// unit tests with fake history, TMDB and library-seed dependencies: no
// network, no keys, no database. Every token/key here is synthetic.
const test = require('node:test');
const assert = require('node:assert/strict');
const personal = require('../src/user-lists/personal.ts');
const rows = require('../src/user-lists/rows.ts');

const CONFIG = {
  tmdbApiKey: 'synthetic-tmdb',
  lang: 'en-US',
  hideAnime: true,
  hideAdultContent: true,
  excludeCategories: ['documentary'],
};

const movie = (id, title, extra = {}) => ({
  id,
  title,
  genre_ids: [28],
  original_language: 'en',
  release_date: '2025-03-01',
  poster_path: `/p${id}.jpg`,
  popularity: 50,
  vote_average: 7,
  ...extra,
});

const series = (id, name, extra = {}) => ({
  id,
  name,
  genre_ids: [18],
  original_language: 'en',
  first_air_date: '2024-02-01',
  poster_path: `/s${id}.jpg`,
  popularity: 40,
  vote_average: 8,
  ...extra,
});

test('recommended movies use in-progress history seeds, score/dedupe and apply filters and watched state', async () => {
  const calls = [];
  const items = await personal.personalRowItems({}, CONFIG, 'recommended', 'movie', {
    historyFor: async () => ({
      continue: [{ type: 'movie', tmdb: 10, title: 'Seed Film' }],
      upnext: [],
      caughtUp: [],
      watched: ['movie:tmdb:111'],
    }),
    librarySeeds: async () => [],
    recommendations: async (key, id, type, lang) => {
      calls.push([key, id, type, lang]);
      return [
        movie(201, 'Match A', { popularity: 100 }),
        movie(10, 'Seed Itself'),
        movie(111, 'Already Watched'),
        movie(202, 'Adult Film', { adult: true }),
        movie(203, 'Anime Film', { original_language: 'ja', genre_ids: [16], isJapaneseAnimation: true }),
        movie(204, 'Documentary', { genre_ids: [99] }),
        movie(205, 'Match B', { popularity: 5 }),
        movie(201, 'Match A duplicate', { popularity: 90 }),
      ];
    },
  });
  assert.deepEqual(calls, [['synthetic-tmdb', 10, 'movie', 'en-US']]);
  assert.deepEqual(items.map((item) => item.title), ['Match A', 'Match B']);
  assert.deepEqual(items[0], {
    type: 'movie',
    title: 'Match A',
    tmdb: 201,
    year: 2025,
    poster: '/p201.jpg',
  });
});

test('recommended series fall back to library seeds and leave caught-up shows out', async () => {
  const seedCalls = [];
  const items = await personal.personalRowItems({}, CONFIG, 'recommended', 'series', {
    historyFor: async () => null,
    librarySeeds: async (_config, type, limit) => {
      seedCalls.push([type, limit]);
      return [50, 60];
    },
    recommendations: async (_key, id) => {
      if (id === 50) return [series(300, 'New Show'), series(401, 'Other Show')];
      return [series(300, 'New Show duplicate'), series(400, 'Second Show')];
    },
  });
  assert.deepEqual(seedCalls, [['series', 6]]);
  assert.deepEqual(items.map((item) => item.tmdb), [300, 401, 400]);
  assert.equal(items[0].year, 2024);
  assert.equal(items[0].poster, '/s300.jpg');
});

test('recommended rows skip caught-up series and never call TMDB without a key', async () => {
  let called = false;
  const items = await personal.personalRowItems({}, { ...CONFIG, hideAnime: false, hideAdultContent: false, excludeCategories: [] }, 'recommended', 'series', {
    historyFor: async () => ({
      continue: [],
      upnext: [{ type: 'series', tmdb: 10 }],
      caughtUp: ['series:tmdb:888'],
      watched: [],
    }),
    librarySeeds: async () => [],
    recommendations: async () => {
      called = true;
      return [series(888, 'Caught Up Show'), series(301, 'Keep Me')];
    },
  });
  assert.equal(called, true);
  assert.deepEqual(items.map((item) => item.tmdb), [301]);
  const none = await personal.personalRowItems({}, { lang: 'en-US' }, 'recommended', 'movie', {
    historyFor: async () => ({ continue: [{ type: 'movie', tmdb: 1 }] }),
    recommendations: async () => { throw new Error('must not call TMDB'); },
  });
  assert.deepEqual(none, []);
});

test('new episodes sorts watched/caught-up shows by next air date, keeps 60 days and applies filters', async () => {
  const seenSeeds = [];
  const info = (id, name, next, extra = {}) => ({
    name,
    poster: `/show${id}.jpg`,
    year: 2020,
    originalLanguage: 'en',
    genres: [18],
    adult: false,
    certification: null,
    isAnime: false,
    next,
    ...extra,
  });
  const items = await personal.personalRowItems({ now: () => Date.parse('2026-01-01T12:00:00Z') }, CONFIG, 'newepisodes', 'series', {
    historyFor: async () => ({
      upnext: [{ type: 'series', tmdb: 10 }],
      continue: [],
      caughtUp: ['series:tmdb:20'],
      watched: [],
    }),
    librarySeeds: async () => [],
    airingInfo: async (_key, id) => {
      seenSeeds.push(id);
      if (id === 10) {
        return info(10, 'Show Ten', { season: 2, episode: 3, name: 'Return', airDate: '2026-01-05' });
      }
      if (id === 20) {
        return info(20, 'Show Twenty', { season: 1, episode: 1, name: 'Pilot', airDate: '2026-01-03' });
      }
      if (id === 30) {
        return info(30, 'Far Future', { season: 1, episode: 1, name: 'Later', airDate: '2026-06-01' });
      }
      if (id === 40) return info(40, 'No Next', null);
      if (id === 50) return info(50, 'Past Show', { season: 1, episode: 1, name: 'Old', airDate: '2025-12-01' });
      if (id === 60) return info(60, 'Anime Show', { season: 1, episode: 1, name: 'Anime', airDate: '2026-01-04' }, { originalLanguage: 'ja', genres: [16], isAnime: true });
      if (id === 70) return info(70, 'Adult Show', { season: 1, episode: 1, name: 'Mature', airDate: '2026-01-04' }, { certification: 'TV-MA' });
      return null;
    },
  });
  assert.deepEqual(seenSeeds, [10, 20]);
  assert.deepEqual(items.map((item) => item.title), ['Show Twenty', 'Show Ten']);
  assert.equal(items[0].type, 'series');
  assert.equal(items[0].tmdb, 20);
  assert.equal(items[0].poster, '/show20.jpg');
  assert.match(items[0].note, /^Next: S01E01 · .*Pilot$/);
  assert.match(items[1].note, /^Next: S02E03 · .*Return$/);
  assert.equal(await personal.personalRowItems({}, CONFIG, 'newepisodes', 'movie', {}).then((out) => out.length), 0);
});

test('new episodes uses library series when there is no watch history, and rows parse cleanly', async () => {
  const seeds = [];
  const items = await personal.personalRowItems({ now: () => Date.parse('2026-01-01T00:00:00Z') }, CONFIG, 'newepisodes', 'series', {
    historyFor: async () => null,
    librarySeeds: async (_config, type, limit) => {
      seeds.push([type, limit]);
      return [77];
    },
    airingInfo: async () => ({
      name: 'Library Show', poster: null, year: 2023, originalLanguage: 'en', genres: [18],
      adult: false, certification: null, isAnime: false,
      next: { season: 3, episode: 10, name: 'Finale', airDate: '2026-01-20' },
    }),
  });
  assert.deepEqual(seeds, [['series', 8]]);
  assert.equal(items.length, 1);
  assert.equal(items[0].tmdb, 77);
  assert.equal(rows.parseUserListId('lelibrary-user-personal-newepisodes-series').list, 'newepisodes');
});
