// Whole-title verification for the public keyword indexes.
//
// TheRARBG, Knaben, The Pirate Bay and the box searches are token matches: a
// title made of short or numeric tokens ("12 12 12", "1923", "9-1-1") matches
// thousands of releases that merely contain "12". For those titles only, a hit
// must contain the whole title, otherwise it is dropped. A title with a real
// word in it (3+ letters) is specific enough that the index's own ranking is
// trusted, so normal titles keep every result they get today.
//
// Anime releases are named in romaji while the metadata title is often the
// English one, so this is only applied to non-anime searches (the caller
// decides) and never to a title that normalises to nothing (non-Latin).

// Lowercase, fold accents, keep letters and digits: "12 12 12" and
// "12.12.12.S01E02" both contain "121212".
function normaliseTitle(value: unknown): string {
  return String(value == null ? '' : value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

// Pure. True when the title has no real word to anchor a keyword search.
function needsWholeTitleMatch(title: unknown): boolean {
  const text = String(title == null ? '' : title);
  if (!/[a-z0-9]/i.test(text)) return false; // nothing to compare: leave it alone
  return !/[a-z]{3,}/i.test(text);
}

// Distinctive words of a title: 3+ letters, stopwords removed. "The Gallerist"
// anchors on "gallerist"; "The Lord of the Rings" anchors on "lord" and
// "rings". A title with no such word (a year, "12 12 12") falls back to the
// whole normalized title.
const STOP_WORDS = new Set(['the', 'and', 'of', 'a', 'an', 'to', 'in', 'on', 'for', 'with', 'from']);

function titleTokens(value: unknown): string[] {
  return String(value == null ? '' : value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
}

function nameTokens(value: unknown): string[] {
  return String(value == null ? '' : value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

// Pure. True when the release can plausibly be that title. A normal title used
// to trust the index's ranking; TheRARBG answered a popular page for The
// Gallerist (issue #35) and every unrelated 2026 release survived. Every
// distinctive word must now appear as a whole word, not a substring: a title
// of "Doc" must not accept "The Good Doctor" or "Doctor Who" (issue #37).
// A franchise title with a colon is also matched by its subtitle: "The Lord of
// the Rings: The Rings of Power" releases are commonly named just "The Rings
// of Power" (issue #38), and requiring "lord" dropped every one of them.
// Anime searches are exempt because their releases are often romaji while the
// metadata title is English.
function hitMatchesTitle(name: unknown, title: unknown, anime = false): boolean {
  if (anime) return true;
  const words = nameTokens(name);
  if (!words.length) return true; // non-Latin release name: nothing to compare
  const tokens = titleTokens(title);
  if (tokens.length && tokens.every((token) => words.includes(token))) return true;
  // Try each colon-separated segment (the full title, then the subtitle) with
  // the same whole-word rule. Only a segment with its own distinctive words
  // can match, so "The Beast" still fails "The Gallerist".
  const segments = String(title == null ? '' : title).split(':').slice(1);
  for (const segment of segments) {
    const segmentTokens = titleTokens(segment);
    if (segmentTokens.length && segmentTokens.every((token) => words.includes(token))) return true;
  }
  if (tokens.length) return false;
  const wanted = normaliseTitle(title);
  if (!wanted) return true;
  return normaliseTitle(name).includes(wanted);
}

interface EpisodeRange { season: number; from: number; to: number }

function parseEpisodeRange(name: unknown): EpisodeRange | null {
  const u = String(name == null ? '' : name).toUpperCase();
  const range = /\bS(\d{1,2})E(\d{1,3})(?:\s*[-–]\s*E?(\d{1,3}))?\b/.exec(u);
  if (range) {
    const season = Number(range[1]);
    const from = Number(range[2]);
    const to = Number(range[3] || range[2]);
    return { season, from: Math.min(from, to), to: Math.max(from, to) };
  }
  const x = /\b(\d{1,2})X(\d{1,3})\b/.exec(u);
  if (x) return { season: Number(x[1]), from: Number(x[2]), to: Number(x[2]) };
  const phrase = /SEASON\s*(\d{1,2})\s*EPISODE\s*(\d{1,3})/.exec(u);
  if (phrase) return { season: Number(phrase[1]), from: Number(phrase[2]), to: Number(phrase[2]) };
  return null;
}

// Pure. A series search for S03E10 must not accept S03E09, S02E10 or a pack
// that stops before episode 10. A season pack ("S03", "Season 3", "Complete
// Series") is accepted; a bare title with no episode marker is not.
function hitMatchesEpisode(name: unknown, season: unknown, episode: unknown): boolean {
  const wantedSeason = Number(season);
  const wantedEpisode = Number(episode);
  if (!Number.isInteger(wantedSeason) || !Number.isInteger(wantedEpisode)) return true;
  const text = String(name == null ? '' : name).toUpperCase();
  if (/\bCOMPLETE\s+(SERIES|SHOW)\b/.test(text)) return true;
  const range = parseEpisodeRange(text);
  if (range) return range.season === wantedSeason && wantedEpisode >= range.from && wantedEpisode <= range.to;
  const pack = /\bS(\d{1,2})(?![\dE])/.exec(text) || /\bSEASON\s*(\d{1,2})\b/.exec(text);
  if (pack) return Number(pack[1]) === wantedSeason;
  return false;
}

// Pure. When a source reports an IMDb id, trust it over the release name.
function hitMatchesImdb(hitImdb: unknown, wantedImdb: unknown): boolean {
  const hit = String(hitImdb || '').trim().toLowerCase();
  const wanted = String(wantedImdb || '').trim().toLowerCase();
  if (!/^tt\d+$/.test(hit) || !/^tt\d+$/.test(wanted)) return true;
  return hit === wanted;
}

export interface TitleMatchApi {
  normaliseTitle: any;
  needsWholeTitleMatch: any;
  hitMatchesTitle: any;
  hitMatchesEpisode: any;
  hitMatchesImdb: any;
}

module.exports = { normaliseTitle, needsWholeTitleMatch, hitMatchesTitle, hitMatchesEpisode, hitMatchesImdb } satisfies TitleMatchApi;
