// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');

const { guessMediaInfo } = require('../src/media/parser.ts');

// Names found wrong by the match bench (scripts/match-bench.ts).

test('"+" between words is a space when the name has no spaces', () => {
  const info = guessMediaInfo('Not+Going+Out+Season+4+Complete+WEB+x264+[i_c]');
  assert.equal(info.title, 'Not Going Out');
  assert.equal(info.season, 4);
  assert.equal(info.isSeries, true);
});

test('a real "+" in a spaced title is kept', () => {
  assert.equal(guessMediaInfo('Cinema Paradiso + Extras 1988 1080p.mkv').year, 1988);
  assert.equal(guessMediaInfo('Movie+ 2010 1080p.mkv').year, 2010);
});

test('dub / voice-over / subtitle label runs end the title and keep the year', () => {
  const heist = guessMediaInfo('Tower.Heist...Dub.+.2x.VO.+.AVO.+.Sub.Rus,.Ukr,.Eng.+.Original.Eng.2011.1080p.BDRip.avc');
  assert.deepEqual([heist.title, heist.year], ['Tower Heist', 2011]);
  const again = guessMediaInfo('You.Again...Dub.+.Original..+.Sub.2010.1080p.BDRip.avc');
  assert.deepEqual([again.title, again.year], ['You Again', 2010]);
  const monte = guessMediaInfo('Monte.Carlo...Dub.Sub.Rus.+.Original.Eng.2011.1080p.BDRip.avc');
  assert.deepEqual([monte.title, monte.year], ['Monte Carlo', 2011]);
  const shorty = guessMediaInfo('Get.Shorty...Dub.+.MVO.+.3x.AVO.+.Original.+.Commentary.+.Sub.1995.1080p.BDRip.avc');
  assert.deepEqual([shorty.title, shorty.year], ['Get Shorty', 1995]);
});

test('titles that merely contain the words stay intact', () => {
  assert.equal(guessMediaInfo('The.Sub.2023.1080p.WEB-DL.mkv').title, 'The Sub');
  assert.equal(guessMediaInfo('Original.Sin.2001.1080p.BluRay.mkv').title, 'Original Sin');
  assert.equal(guessMediaInfo('Dub.Club.2019.1080p.mkv').title, 'Dub Club');
});

test('a leading emoji or symbol is not part of the title', () => {
  const info = guessMediaInfo('📄.Chestnut.Hero.of.Central.Park.2004.WEB-DL.1080p.mkv');
  assert.deepEqual([info.title, info.year], ['Chestnut Hero Of Central Park', 2004]);
});

test('"Uncut" and "Uncensored" end the title', () => {
  const info = guessMediaInfo('Comedy Central Roast Of Flavor Flav Uncut & Uncensored DVDRip x264');
  assert.equal(info.title, 'Comedy Central Roast Of Flavor Flav');
  assert.equal(guessMediaInfo('Uncut.Gems.2019.1080p.mkv').title, 'Uncut Gems');
});

test('titles that contain the label words are unchanged', () => {
  assert.equal(guessMediaInfo('South Park Bigger Longer and Uncut 1999 UHD BluRay 2160p HDR10 Dolby TrueHD 5.1 x265-E').title, 'South Park Bigger Longer And Uncut');
});

test('a bracketed release tag before an emoji strips both', () => {
  const info = guessMediaInfo('[COMET] 📄 Undertone.2025.x265.WEB-DL.2160p.HDR10Plus.zDmitriy.mkv');
  assert.deepEqual([info.title, info.year], ['Undertone', 2025]);
  assert.equal(info.isSeries, false);
});

test('a trailing Season label is not part of the series title', () => {
  for (const [name, season, year] of [
    ['Loki Season 01 S01 [2021] 2160p UHD BDRip DV HDR10 x265 TrueHD Atmos 7.1 Kira [SEV]', 1, 2021],
    ['Loki Season 02 S02 [2023] 2160p UHD BDRip DV HDR10 x265 TrueHD Atmos 7.1 Kira [SEV]', 2, 2023],
  ]) {
    const info = guessMediaInfo(name);
    assert.equal(info.title, 'Loki', name);
    assert.equal(info.isSeries, true, name);
    assert.equal(info.season, season, name);
    assert.equal(info.year, year, name);
  }
});
