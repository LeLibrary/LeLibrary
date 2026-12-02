import { useState } from 'react';
import { setupCopy } from '@/features/setup/shared/setup-copy';

// Preferred release groups and per-resolution result caps.
//
// Groups are free text so a new group always works, but the field also offers
// the groups that actually show up in release names, so nobody has to guess a
// spelling. Caps are a fixed list of counts per quality: a select is clearer
// than a number box and makes "Unlimited" an explicit choice rather than an
// empty field.
export const RES_CAP_BUCKETS = [
  { id: '4k', label: '4K' },
  { id: '1080p', label: '1080p' },
  { id: '720p', label: '720p' },
  { id: 'other', label: 'Other' },
] as const;

export const CAP_OPTIONS = [0, 1, 2, 3, 4, 5, 6, 8, 10] as const;

// Common groups seen in scene, P2P and anime release names. Kept as plain data
// so the picker can suggest them without any network call.
export const KNOWN_GROUPS = [
  { name: 'FLUX', note: 'WEB-DL, very common' },
  { name: 'ETHEL', note: 'WEB-DL' },
  { name: 'NTb', note: 'BluRay' },
  { name: 'KOGi', note: 'BluRay' },
  { name: 'EPSiLON', note: 'BluRay' },
  { name: 'CiNEPHiLES', note: 'BluRay' },
  { name: 'HONE', note: 'BluRay' },
  { name: 'playWEB', note: 'WEB-DL' },
  { name: 'SMURF', note: 'WEB-DL' },
  { name: 'NTG', note: 'WEB-DL' },
  { name: 'SiGMA', note: 'WEB-DL' },
  { name: 'Kitsune', note: 'WEB-DL' },
  { name: 'Vyndros', note: 'Remux and encodes' },
  { name: 'D-Z0N3', note: 'Remux' },
  { name: 'TAoE', note: 'Remux' },
  { name: 'BLURANiUM', note: 'Remux' },
  { name: 'EDITH', note: 'WEB-DL' },
  { name: 'NAHOM', note: 'WEB-DL' },
  { name: 'QxR', note: 'Encodes' },
  { name: 'PSA', note: 'Encodes' },
  { name: 'GalaxyRG', note: 'Encodes' },
  { name: 'YIFY', note: 'Small encodes' },
  { name: 'SubsPlease', note: 'Anime' },
  { name: 'Erai-raws', note: 'Anime' },
  { name: 'Judas', note: 'Anime' },
  { name: 'EMBER', note: 'Anime' },
] as const;

export function cleanGroupInput(text: string): string[] {
  const out: string[] = [];
  for (const part of text.split(',')) {
    const g = part.trim();
    if (g && g.length <= 24 && !out.some((kept) => kept.toUpperCase() === g.toUpperCase())) out.push(g);
    if (out.length >= 20) break;
  }
  return out;
}

// Pure. The typed text (one group, or a comma list) appended to the chosen
// groups, without duplicates and never past the 20-group limit.
export function appendGroups(groups: string[], raw: string): string[] {
  const parsed = cleanGroupInput(String(raw || ''));
  if (parsed.length === 0) return groups;
  const next = groups.slice();
  for (const name of parsed) {
    if (next.length >= 20) break;
    if (next.some((group) => group.toUpperCase() === name.toUpperCase())) continue;
    next.push(name);
  }
  return next;
}

export function PreferredGroupsSection({ groups, onGroups, caps, onCaps }: {
  groups: string[];
  onGroups: (next: string[]) => void;
  caps: Record<string, number>;
  onCaps: (next: Record<string, number>) => void;
}) {
  const [text, setText] = useState('');

  // Append the typed groups, never replace: the field used to commit on every
  // keystroke, so typing a custom group wiped every group already chosen
  // (issue #34). One field also accepts a pasted comma list.
  function addGroups(raw: string) {
    const next = appendGroups(groups, raw);
    if (next.length !== groups.length) onGroups(next);
  }

  function submitText() {
    addGroups(text);
    setText('');
  }

  function removeGroup(name: string) {
    onGroups(groups.filter((group) => group !== name));
  }

  function moveGroup(index: number, direction: -1 | 1) {
    const next = index + direction;
    if (next < 0 || next >= groups.length) return;
    const copy = groups.slice();
    const [moved] = copy.splice(index, 1);
    if (moved === undefined) return;
    copy.splice(next, 0, moved);
    onGroups(copy);
  }

  function setCap(bucket: string, value: string) {
    const next = { ...caps };
    const n = Math.floor(Number(value));
    if (!Number.isFinite(n) || n <= 0) delete next[bucket];
    else next[bucket] = n;
    onCaps(next);
  }

  const suggestions = KNOWN_GROUPS.filter(
    (entry) => !groups.some((group) => group.toUpperCase() === entry.name.toUpperCase()),
  ).slice(0, 12);

  return (
    <div className="pg-card">
      <div className="pg-head">
        <strong>{setupCopy('Preferred groups', 'Preferred groups')}</strong>
        <small>{setupCopy(
          'Release groups you trust most, in order. Their results list first; your owned copy still leads.',
          'Release groups you trust most, in order. Their results list first; your owned copy still leads.',
        )}</small>
      </div>

      {groups.length > 0 && (
        <ol className="pg-chips">
          {groups.map((group, index) => (
            <li key={group} className="pg-chip">
              <span className="pg-chip-rank">{index + 1}</span>
              <span className="pg-chip-name" data-i18n-preserve>{group}</span>
              <span className="pg-chip-actions">
                <button type="button" aria-label={`Move ${group} earlier`} disabled={index === 0} onClick={() => moveGroup(index, -1)}>↑</button>
                <button type="button" aria-label={`Move ${group} later`} disabled={index === groups.length - 1} onClick={() => moveGroup(index, 1)}>↓</button>
                <button type="button" aria-label={`Remove ${group}`} onClick={() => removeGroup(group)}>✕</button>
              </span>
            </li>
          ))}
        </ol>
      )}

      <div className="pg-add">
        <input
          type="text" value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            submitText();
          }}
          list="pg-known-groups"
          placeholder={setupCopy('Type a group, or pick one below', 'Type a group, or pick one below')}
          aria-label={setupCopy('Preferred groups', 'Preferred groups')}
          autoComplete="off" spellCheck={false}
        />
        <datalist id="pg-known-groups">
          {KNOWN_GROUPS.map((entry) => <option key={entry.name} value={entry.name} />)}
        </datalist>
        <button
          type="button" className="pg-add-btn"
          disabled={!text.trim() || groups.length >= 20}
          onClick={submitText}
        >
          {setupCopy('Add', 'Add')}
        </button>
      </div>

      {suggestions.length > 0 && groups.length < 20 && (
        <div className="pg-suggest">
          <span className="pg-suggest-label">{setupCopy('Common groups', 'Common groups')}</span>
          <div className="pg-suggest-row">
            {suggestions.map((entry) => (
              <button key={entry.name} type="button" className="pg-suggest-chip" title={entry.note} onClick={() => addGroups(entry.name)}>
                {entry.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="pg-head pg-head-caps">
        <strong>{setupCopy('Max per resolution', 'Max per resolution')}</strong>
        <small>{setupCopy(
          'How many external results to keep per quality. Owned copies are never capped.',
          'How many external results to keep per quality. Owned copies are never capped.',
        )}</small>
      </div>
      <div className="pg-caps">
        {RES_CAP_BUCKETS.map((bucket) => {
          const value = caps[bucket.id] ?? 0;
          return (
            <label className="pg-cap" key={bucket.id}>
              <span>{bucket.label}</span>
              <select
                value={String(value)}
                onChange={(event) => setCap(bucket.id, event.target.value)}
                aria-label={`${bucket.label} ${setupCopy('Max per resolution', 'Max per resolution')}`}
              >
                {CAP_OPTIONS.map((option) => (
                  <option key={option} value={String(option)}>
                    {option === 0 ? setupCopy('Unlimited', 'Unlimited') : String(option)}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
      </div>
    </div>
  );
}
