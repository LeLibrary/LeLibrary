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

// Pure. True when the release can plausibly be that title. A normal title used
// to trust the index's ranking; TheRARBG answered a popular page for The
// Gallerist (issue #35) and every unrelated 2026 release survived. Every
// distinctive word must now appear. Anime searches are exempt because their
// releases are often romaji while the metadata title is English.
function hitMatchesTitle(name: unknown, title: unknown, anime = false): boolean {
  if (anime) return true;
  const normalName = normaliseTitle(name);
  if (!normalName) return true; // non-Latin release name: nothing to compare
  const tokens = titleTokens(title);
  if (tokens.length) return tokens.every((token) => normalName.includes(token));
  const wanted = normaliseTitle(title);
  if (!wanted) return true;
  return normalName.includes(wanted);
}

export interface TitleMatchApi {
  normaliseTitle: any;
  needsWholeTitleMatch: any;
  hitMatchesTitle: any;
}

module.exports = { normaliseTitle, needsWholeTitleMatch, hitMatchesTitle } satisfies TitleMatchApi;
