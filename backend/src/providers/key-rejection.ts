'use strict';
// Fail-fast for dead provider keys. A 401/403 means the key is wrong, banned
// or revoked: asking the provider again cannot fix it, so every repeated call
// is pure hammering. Once a key is rejected, all dispatch paths (downloads,
// files, stream links, playback status) throw a local, classifiable error
// without touching the network, until the cooldown passes or a call succeeds.
// A changed key is a different fingerprint, so fixing the key resumes at once.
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

// True when this exact key was recently rejected: callers must fail fast.
function isRejected(provider: unknown, key: unknown, now: number = Date.now()): boolean {
  return fresh(entryFor(provider, key), now);
}

// How many times this key has been rejected inside the window (0 = never).
// New rejections keep the original firstAt so a persistently dead key does
// not slide its window forward forever; each rejection still refreshes the
// cooldown from its own time.
function strikes(provider: unknown, key: unknown, now: number = Date.now()): number {
  const entry = entryFor(provider, key);
  return entry && fresh(entry, now) ? entry.strikes : 0;
}

function noteRejection(provider: unknown, key: unknown, now: number = Date.now()): { strikes: number } | null {
  const fp = fingerprint(provider, key);
  if (!fp) return null;
  const previous = seen.get(fp);
  const entry: RejectionEntry = {
    firstAt: previous && fresh(previous, now) ? previous.firstAt : now,
    lastAt: now,
    strikes: previous && fresh(previous, now) ? previous.strikes + 1 : 1,
  };
  boundedSet(seen, fp, entry, MAX_ENTRIES, (value: RejectionEntry) => now - value.lastAt >= REJECT_TTL_MS);
  return { strikes: entry.strikes };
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
