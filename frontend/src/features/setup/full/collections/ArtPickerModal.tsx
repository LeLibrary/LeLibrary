import { useMemo, useState } from 'react';
import type { FolderArtItem } from '@/features/setup/full/collections/curated-packs';

// Bundled folder artwork: every Quick Pack folder's cover/hero pair plus the
// Hub covers. Choosing one sets both images, so a folder never needs a pasted
// URL unless the person wants separate pictures.
export function ArtPickerModal({ open, library, suggestedId = '', selectedCover = '', onChoose, onClose }: {
  open: boolean;
  library: FolderArtItem[];
  // The folder's own id: its bundled art is marked and sorted first.
  suggestedId?: string;
  selectedCover?: string;
  onChoose: (item: FolderArtItem) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [pack, setPack] = useState('');

  const packs = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of library) {
      const name = item.pack || 'Quick Pack';
      if (seen.has(name)) continue;
      seen.add(name);
      out.push(name);
    }
    return out;
  }, [library]);

  if (!open) return null;

  const needle = query.trim().toLowerCase();
  const items = library
    .filter((item) => (!pack || item.pack === pack))
    .filter((item) => !needle || `${item.title} ${item.pack}`.toLowerCase().includes(needle))
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const aSuggested = a.item.id === suggestedId ? 1 : 0;
      const bSuggested = b.item.id === suggestedId ? 1 : 0;
      return bSuggested - aSuggested || a.index - b.index;
    })
    .map((entry) => entry.item);

  return (
    <div
      className="app-modal art-picker-modal" role="dialog" aria-modal="true"
      aria-label="Choose folder artwork"
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="app-modal-box art-picker">
        <div className="app-modal-head">
          <div>
            <span className="setup-kicker">Our images</span>
            <h3>Choose folder artwork</h3>
            <p>These covers are bundled with LeLibrary and are sent through in the folder configuration.</p>
          </div>
          <button type="button" className="eye-btn" aria-label="Close" onClick={onClose}>✕</button>
        </div>
        <div className="art-picker-toolbar">
          <div className="search-control">
            <input
              type="search" placeholder="Search folder artwork" aria-label="Search folder artwork"
              value={query} onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <label className="art-picker-pack">
            <span>Pack</span>
            <select value={pack} onChange={(event) => setPack(event.target.value)} aria-label="Filter artwork by pack">
              <option value="">All packs</option>
              {packs.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <span className="result-count">{`${items.length} images`}</span>
        </div>
        <div className="art-picker-grid">
          {items.map((item) => {
            const selected = selectedCover !== '' && selectedCover === item.cover;
            return (
              <button
                key={`${item.pack}:${item.id}:${item.cover}`} type="button"
                className={`art-picker-card${selected ? ' is-selected' : ''}`}
                aria-pressed={selected}
                aria-label={`Use ${item.title} artwork`}
                onClick={() => onChoose(item)}
              >
                <span className="art-picker-art">
                  <img src={item.cover} alt="" loading="lazy" />
                  {item.id === suggestedId && <span className="art-picker-suggested">Suggested</span>}
                  {selected && <span className="art-picker-selected">Selected</span>}
                </span>
                <strong data-i18n-preserve>{item.title}</strong>
                <small data-i18n-preserve>{item.pack}</small>
              </button>
            );
          })}
          {items.length === 0 && <p className="setup-note">No folder artwork matches that search.</p>}
        </div>
        <div className="app-modal-actions">
          <button type="button" className="setup-secondary" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
