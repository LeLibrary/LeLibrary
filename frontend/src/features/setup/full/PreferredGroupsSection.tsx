import { useState } from 'react';
import { setupCopy } from '@/features/setup/shared/setup-copy';

// Preferred release groups (issue #26) and per-resolution result caps
// (issue #25 follow-up). Groups are free text in rank order; caps are
// per-bucket maximums for externals only (owned copies are never capped).
export const RES_CAP_BUCKETS = [
  { id: '4k', label: '4K' },
  { id: '1080p', label: '1080p' },
  { id: '720p', label: '720p' },
  { id: 'other', label: 'Other' },
] as const;

export function cleanGroupInput(text: string): string[] {
  const out: string[] = [];
  for (const part of text.split(',')) {
    const g = part.trim().toUpperCase();
    if (g && g.length <= 24 && !out.includes(g)) out.push(g);
    if (out.length >= 20) break;
  }
  return out;
}

export function PreferredGroupsSection({ groups, onGroups, caps, onCaps }: {
  groups: string[];
  onGroups: (next: string[]) => void;
  caps: Record<string, number>;
  onCaps: (next: Record<string, number>) => void;
}) {
  const [text, setText] = useState(() => groups.join(', '));

  function commitGroups(value: string) {
    setText(value);
    onGroups(cleanGroupInput(value));
  }

  function setCap(bucket: string, raw: string) {
    const next = { ...caps };
    const n = Math.floor(Number(raw));
    if (raw.trim() === '' || !Number.isFinite(n) || n <= 0) delete next[bucket];
    else next[bucket] = n;
    onCaps(next);
  }

  return (
    <div className="custom-addon-add">
      <div>
        <strong>{setupCopy('Preferred groups', 'Preferred groups')}</strong>
        <small>{setupCopy(
          'Release groups you trust most, in order. Their results list first; your owned copy still leads.',
          'Release groups you trust most, in order. Their results list first; your owned copy still leads.',
        )}</small>
      </div>
      <span className="custom-addon-row">
        <input
          type="text" value={text} onChange={(event) => commitGroups(event.target.value)}
          placeholder="FLUX, ETHEL, Kitsune" aria-label={setupCopy('Preferred groups', 'Preferred groups')}
          autoComplete="off" spellCheck={false}
        />
      </span>
      <div>
        <strong>{setupCopy('Max per resolution', 'Max per resolution')}</strong>
        <small>{setupCopy(
          'How many external results to keep per quality. Empty means unlimited. Owned copies are never capped.',
          'How many external results to keep per quality. Empty means unlimited. Owned copies are never capped.',
        )}</small>
      </div>
      <span className="custom-addon-row">
        {RES_CAP_BUCKETS.map((bucket) => (
          <label key={bucket.id} style={{ flex: '1 1 0', minWidth: 0 }}>
            <small>{bucket.label}</small>
            <input
              type="number" min={1} max={99} value={caps[bucket.id] ?? ''}
              onChange={(event) => setCap(bucket.id, event.target.value)}
              aria-label={bucket.label}
              autoComplete="off" style={{ width: '100%' }}
            />
          </label>
        ))}
      </span>
    </div>
  );
}
