'use strict';
// Fail-fast for dead provider keys. A rejected key cannot be fixed by asking
// again, so every repeated call is pure hammering. Once a key is confirmed
// dead, all dispatch paths (downloads, files, stream links, playback status)
// throw a local, classifiable error without touching the network, until the
// cooldown passes or a call succeeds. A changed key is a different
// fingerprint, so fixing the key resumes at once.
//
// A single bare 403 never parks on its own: providers also 403 during their
// own outages (Cloudflare, gateway), which looks identical to a banned key
// once the adapter has discarded the response body. Parking needs either a
// definitive signal (401, or body text naming the key as invalid) or two
// strikes inside the window. A lone transient 403 therefore costs exactly one
// failed request, never a day-long pause.
//
// Only fingerprints (SHA-256 of provider + key) are stored: the raw key never
// appears here and must never be logged by callers either. The library engine
// keeps its own per-scope 24h pause (AUTH_PAUSE_MS in change-probe.ts); this
// TTL matches it so per-request traffic stops for the same window.

const crypto = require('crypto');
const { boundedSet } = require('../runtime/bounded-map.ts');

const REJECT_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 5000;

interface RejectionEntry {
  firstAt: number;
  lastAt: number;
  strikes: number;
  // Set by a definitive signal (401, explicit invalid-key body). A confirmed
  // entry parks immediately; otherwise two strikes are required.
  confirmed: boolean;
}

const seen = new Map<string, RejectionEntry>();

function fingerprint(provider: unknown, key: unknown): string | null {
  const name = String(provider || '').trim();
  const secret = String(key || '');
  if (!name || !secret) return null;
  return crypto.createHash('sha256').update(`${name}:${secret}`).digest('hex');
}

function entryFor(provider: unknown, key: unknown): RejectionEntry | null {
  const fp = fingerprint(provider, key);
  if (!fp) return null;
  return seen.get(fp) || null;
}

function fresh(entry: RejectionEntry | null, now: number): entry is RejectionEntry {
  return Boolean(entry) && now - (entry as RejectionEntry).lastAt < REJECT_TTL_MS;
}

// True when this exact key is confirmed dead: callers must fail fast.
function isRejected(provider: unknown, key: unknown, now: number = Date.now()): boolean {
  const entry = entryFor(provider, key);
  if (!fresh(entry, now) || !entry) return false;
  return entry.confirmed || entry.strikes >= 2;
}

// How many times this key has been rejected inside the window (0 = never).
// New rejections keep the original firstAt so a persistently dead key does
// not slide its window forward forever; each rejection still refreshes the
// cooldown from its own time.
function strikes(provider: unknown, key: unknown, now: number = Date.now()): number {
  const entry = entryFor(provider, key);
  return entry && fresh(entry, now) ? entry.strikes : 0;
}

// definitive = true parks immediately (401, or a body naming the key as
// invalid). Otherwise the strike only counts: a second strike inside the
// window parks. Returns whether the key is now parked.
function noteRejection(provider: unknown, key: unknown, definitive: boolean = false, now: number = Date.now()): { strikes: number; parked: boolean } | null {
  const fp = fingerprint(provider, key);
  if (!fp) return null;
  const previous = seen.get(fp);
  const live = previous && fresh(previous, now) ? previous : null;
  const entry: RejectionEntry = {
    firstAt: live ? live.firstAt : now,
    lastAt: now,
    strikes: live ? live.strikes + 1 : 1,
    confirmed: Boolean(live && live.confirmed) || definitive,
  };
  boundedSet(seen, fp, entry, MAX_ENTRIES, (value: RejectionEntry) => now - value.lastAt >= REJECT_TTL_MS);
  const parked = entry.confirmed || entry.strikes >= 2;
  return { strikes: entry.strikes, parked };
}

function noteSuccess(provider: unknown, key: unknown): void {
  const fp = fingerprint(provider, key);
  if (fp) seen.delete(fp);
}

export interface KeyRejectionApi {
  REJECT_TTL_MS: number;
  fingerprint: typeof fingerprint;
  isRejected: typeof isRejected;
  strikes: typeof strikes;
  noteRejection: typeof noteRejection;
  noteSuccess: typeof noteSuccess;
}

module.exports = { REJECT_TTL_MS, fingerprint, isRejected, strikes, noteRejection, noteSuccess } satisfies KeyRejectionApi;
