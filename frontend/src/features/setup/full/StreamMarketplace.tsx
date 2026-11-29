import { useMemo, useState } from 'react';
import { Modal } from '@/features/setup/shared/Modal';
import { setupCopy } from '@/features/setup/shared/setup-copy';
import { useFeatures } from '@/features/site/site-hooks';
import { INDEXER_BOX_TYPES, type IndexerBoxRef } from '@/features/setup/shared/indexer-boxes';

// The stream marketplace: one place to switch sources on or off, order them and
// add your own indexer boxes. Cards rather than rows so it stays readable on a
// phone; the sheet is the whole surface, the page only shows a summary.
export interface MarketplaceSource {
  id: string;
  name: string;
  logo: string;
  desc: string;
  kind: 'builtin' | 'native' | 'community';
}

export const MARKETPLACE_SOURCES: MarketplaceSource[] = [
  { id: 'knaben', name: 'KNABEN', logo: '/addon-logos/knaben.png', desc: 'Public torrent index search, resolved through your debrid account.', kind: 'builtin' },
  { id: 'piratebay', name: 'The Pirate Bay', logo: '/addon-logos/tpb.svg', desc: 'The largest public torrent index.', kind: 'native' },
  { id: 'therarbg', name: 'TheRARBG', logo: '/addon-logos/therarbg.png', desc: 'Movies and series from the RARBG successor index.', kind: 'native' },
  { id: 'yts', name: 'YTS', logo: '/addon-logos/yts.svg', desc: 'Movie releases in many qualities.', kind: 'native' },
  { id: 'limetorrents', name: 'LimeTorrents', logo: '/addon-logos/limetorrents.png', desc: 'Long-running public torrent index.', kind: 'native' },
  { id: 'bitdig', name: 'BitTorrent DHT', logo: '/addon-logos/btdig.png', desc: 'Searches the DHT itself for releases smaller trackers miss.', kind: 'native' },
  { id: 'torrentdownloads', name: 'TorrentDownloads', logo: '/addon-logos/torrentdownloads.png', desc: 'Public index with older and niche releases.', kind: 'native' },
  { id: 'nyaa', name: 'Nyaa', logo: '/addon-logos/nyaa.png', desc: 'Anime-focused public index.', kind: 'native' },
  { id: 'torrentio', name: 'Torrentio', logo: 'https://cdn.brandfetch.io/idmo5AU-sJ/w/204/h/185/theme/dark/logo.png?c=1dxbfHSJFAPEGdCLU4o5B', desc: 'Broad torrent and debrid coverage.', kind: 'community' },
  { id: 'comet', name: 'Comet', logo: '/addon-logos/comet.png', desc: 'Fast curated debrid results.', kind: 'community' },
  { id: 'meteor', name: 'Meteor', logo: '/addon-logos/meteor.png', desc: 'Torrent and debrid streams, plus Usenet with TorBox Pro.', kind: 'community' },
  { id: 'mediafusion', name: 'MediaFusion', logo: '/addon-logos/mediafusion.png', desc: 'Movies, series and anime coverage.', kind: 'community' },
  { id: 'jackettio', name: 'Jackettio', logo: '/addon-logos/jackettio.png', desc: 'Extra tracker results through debrid.', kind: 'community' },
];

const GROUPS = [
  { kind: 'builtin', title: 'Built-in search' },
  { kind: 'native', title: 'Public indexes' },
  { kind: 'community', title: 'Community addons' },
] as const;

export function MarketplaceCard({ source, on, position, unavailable, onToggle, onMove, canMoveUp, canMoveDown }: {
  source: MarketplaceSource;
  on: boolean;
  position: number;
  unavailable: boolean;
  onToggle: () => void;
  onMove: (direction: -1 | 1) => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
}) {
  return (
    <article className={`mk-card${on ? ' is-on' : ''}${unavailable ? ' is-blocked' : ''}`}>
      <span className="mk-card-logo">
        <img
          src={source.logo} alt=""
          className={source.id === 'knaben' ? 'knaben-logo' : undefined}
          onError={(event) => {
            const parent = event.currentTarget.parentElement;
            if (parent) parent.textContent = source.name.slice(0, 2).toUpperCase();
          }}
        />
      </span>
      <span className="mk-card-id">
        <strong data-i18n-preserve>{source.name}</strong>
        <small>{unavailable ? setupCopy('Blocked from this server', 'Blocked from this server') : source.desc}</small>
      </span>
      {on && (
        <span className="mk-card-order" aria-hidden={false}>
          <span className="mk-card-rank">{position + 1}</span>
          <button type="button" className="eye-btn" aria-label={`Move ${source.name} earlier`} disabled={!canMoveUp} onClick={() => onMove(-1)}>↑</button>
          <button type="button" className="eye-btn" aria-label={`Move ${source.name} later`} disabled={!canMoveDown} onClick={() => onMove(1)}>↓</button>
        </span>
      )}
      <button
        type="button" className={`mk-card-toggle${on ? ' is-on' : ''}`} aria-pressed={on}
        disabled={!on && unavailable} onClick={onToggle}
      >
        {on ? setupCopy('On', 'On') : unavailable ? setupCopy('Blocked', 'Blocked') : setupCopy('Off', 'Off')}
      </button>
    </article>
  );
}

export function StreamMarketplaceModal({ open, onClose, selected, onChange, boxes, onAddBox, onRemoveBox, custom = [], onAddCustom, onRemoveCustom, searchBuiltIn = true, onSearchBuiltIn, onBoxOptionProp }: {
  open: boolean;
  onClose: () => void;
  selected: string[];
  onChange: (next: string[]) => void;
  boxes: IndexerBoxRef[];
  onAddBox: (type: string, url: string, apiKey: string) => Promise<string | null>;
  onRemoveBox: (id: string) => void;
  // Search LeLibrary's own indexers. On by default.
  searchBuiltIn?: boolean;
  onSearchBuiltIn?: (next: boolean) => void;
  // Per-box search options.
  onBoxOptionProp?: (id: string, patch: { fallbackOnly?: boolean; hideRepeated?: boolean }) => void;
  custom?: { id: string; name: string }[];
  onAddCustom?: (url: string) => Promise<string | null>;
  onRemoveCustom?: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'all' | 'on'>('all');
  const [boxOpen, setBoxOpen] = useState(false);
  const [boxType, setBoxType] = useState<string>('prowlarr');
  const [customOpen, setCustomOpen] = useState(false);
  const [customUrl, setCustomUrl] = useState('');
  const [customBusy, setCustomBusy] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);
  const unavailable = new Set(useFeatures()?.unavailableStreamAddons ?? []);
  const onBoxOption = onBoxOptionProp ?? (() => undefined);

  async function addCustom(event: React.FormEvent) {
    event.preventDefault();
    if (!onAddCustom || customBusy) return;
    setCustomBusy(true);
    setCustomError(null);
    const error = await onAddCustom(customUrl);
    setCustomBusy(false);
    if (error) setCustomError(error);
    else { setCustomUrl(''); setCustomOpen(false); }
  }

  function toggle(id: string) {
    onChange(selected.includes(id) ? selected.filter((kept) => kept !== id) : [...selected, id]);
  }

  function move(id: string, direction: -1 | 1) {
    const index = selected.indexOf(id);
    const next = index + direction;
    if (index < 0 || next < 0 || next >= selected.length) return;
    const copy = selected.slice();
    copy.splice(index, 1);
    copy.splice(next, 0, id);
    onChange(copy);
  }

  const needle = query.trim().toLowerCase();
  const matches = (source: MarketplaceSource) => !needle || source.name.toLowerCase().includes(needle) || source.desc.toLowerCase().includes(needle);

  const grouped = useMemo(() => GROUPS.map((group) => ({
    ...group,
    items: MARKETPLACE_SOURCES.filter((source) => source.kind === group.kind && matches(source)),
  })).filter((group) => group.items.length > 0), [needle]);

  const enabled = selected.slice();

  return (
    <Modal open={open} title={setupCopy('Stream sources', 'Stream sources')} subtitle={setupCopy('Switch sources on, order them, or add your own.', 'Switch sources on, order them, or add your own.')} onClose={onClose}>
      <div className="mk-sheet">
        <div className="mk-toolbar">
          <input
            type="search" value={query} onChange={(event) => setQuery(event.target.value)}
            placeholder={setupCopy('Search sources', 'Search sources')} aria-label={setupCopy('Search sources', 'Search sources')}
            autoComplete="off"
          />
          {onSearchBuiltIn && (
            <label className="mk-opt mk-opt-top">
              <input type="checkbox" checked={searchBuiltIn} onChange={(event) => onSearchBuiltIn(event.target.checked)} />
              <span>{setupCopy('Search built-in indexers', 'Search built-in indexers')}</span>
            </label>
          )}
          <div className="mk-tabs" role="group">
            <button type="button" className={tab === 'all' ? 'is-on' : ''} onClick={() => setTab('all')}>{setupCopy('All', 'All')}</button>
            <button type="button" className={tab === 'on' ? 'is-on' : ''} onClick={() => setTab('on')}>{setupCopy('On', 'On')}</button>
          </div>
        </div>

        {tab === 'all' ? (
          <>
            {grouped.map((group) => (
              <section className="mk-group" key={group.kind}>
                <h4>{setupCopy(group.title, group.title)}</h4>
                <div className="mk-grid">
                  {group.items.map((source) => {
                    const position = selected.indexOf(source.id);
                    return (
                      <MarketplaceCard
                        key={source.id} source={source} on={position > -1} position={position}
                        unavailable={unavailable.has(source.id)}
                        onToggle={() => toggle(source.id)}
                        onMove={(direction) => move(source.id, direction)}
                        canMoveUp={position > 0}
                        canMoveDown={position > -1 && position < selected.length - 1}
                      />
                    );
                  })}
                </div>
              </section>
            ))}
            <section className="mk-group">
              <h4>{setupCopy('Your indexer boxes', 'Your indexer boxes')}</h4>
              <div className="mk-grid">
                {boxes.map((box) => (
                  <article className="mk-card is-on" key={box.id}>
                    <span className="mk-card-logo"><span aria-hidden="true">⚙️</span></span>
                    <span className="mk-card-id">
                      <strong data-i18n-preserve>{box.name}</strong>
                      <small>{box.type}</small>
                    </span>
                    <span className="mk-card-order">
                      <span className="mk-card-rank">{selected.indexOf(box.id) + 1 || '-'}</span>
                      <button type="button" className="eye-btn" aria-label={`Move ${box.name} earlier`} disabled={selected.indexOf(box.id) <= 0} onClick={() => move(box.id, -1)}>↑</button>
                      <button type="button" className="eye-btn" aria-label={`Move ${box.name} later`} disabled={selected.indexOf(box.id) < 0 || selected.indexOf(box.id) >= selected.length - 1} onClick={() => move(box.id, 1)}>↓</button>
                    </span>
                    <button type="button" className="eye-btn" aria-label={`Remove ${box.name}`} onClick={() => onRemoveBox(box.id)}>✕</button>
                    <div className="mk-card-opts">
                      <label className="mk-opt">
                        <input type="checkbox" checked={box.fallbackOnly === true} onChange={(event) => onBoxOption(box.id, { fallbackOnly: event.target.checked })} />
                        <span>{setupCopy('Search lower priorities only as a fallback', 'Search lower priorities only as a fallback')}</span>
                      </label>
                      <label className="mk-opt">
                        <input type="checkbox" checked={box.hideRepeated === true} onChange={(event) => onBoxOption(box.id, { hideRepeated: event.target.checked })} />
                        <span>{setupCopy('Hide repeated releases', 'Hide repeated releases')}</span>
                      </label>
                    </div>
                  </article>
                ))}
                <button type="button" className="mk-add" onClick={() => { setBoxType('newznab'); setBoxOpen(true); }}>
                  <span aria-hidden="true">＋</span>
                  <strong>{setupCopy('Add newznab indexer', 'Add newznab indexer')}</strong>
                  <small>{setupCopy('Any Newznab or Torznab endpoint, including NZBHydra', 'Any Newznab or Torznab endpoint, including NZBHydra')}</small>
                </button>
                <button type="button" className="mk-add" onClick={() => { setBoxType('prowlarr'); setBoxOpen(true); }}>
                  <span aria-hidden="true">＋</span>
                  <strong>{setupCopy('Add your indexer', 'Add your indexer')}</strong>
                  <small>{setupCopy('Jackett, Prowlarr, NZBHydra, Torznab, Newznab', 'Jackett, Prowlarr, NZBHydra, Torznab, Newznab')}</small>
                </button>
              </div>
              {boxOpen && (
                <IndexerBoxSheet type={boxType} onType={setBoxType} onAdd={onAddBox} count={boxes.length} onDone={() => setBoxOpen(false)} />
              )}
            </section>
            {onAddCustom && (
              <section className="mk-group">
                <h4>{setupCopy('Your own addons', 'Your own addons')}</h4>
                <div className="mk-grid">
                  {custom.map((row) => (
                    <article className="mk-card is-on" key={row.id}>
                      <span className="mk-card-logo"><span aria-hidden="true">⚡</span></span>
                      <span className="mk-card-id">
                        <strong data-i18n-preserve>{row.name}</strong>
                        <small>{setupCopy('Your own addon', 'Your own addon')}</small>
                      </span>
                      <span className="mk-card-order">
                        <span className="mk-card-rank">{selected.indexOf(row.id) + 1 || '-'}</span>
                        <button type="button" className="eye-btn" aria-label={`Move ${row.name} earlier`} disabled={selected.indexOf(row.id) <= 0} onClick={() => move(row.id, -1)}>↑</button>
                        <button type="button" className="eye-btn" aria-label={`Move ${row.name} later`} disabled={selected.indexOf(row.id) < 0 || selected.indexOf(row.id) >= selected.length - 1} onClick={() => move(row.id, 1)}>↓</button>
                      </span>
                      <button type="button" className="eye-btn" aria-label={`Remove ${row.name}`} onClick={() => onRemoveCustom?.(row.id)}>✕</button>
                    </article>
                  ))}
                  <button type="button" className="mk-add" onClick={() => setCustomOpen((value) => !value)}>
                    <span aria-hidden="true">＋</span>
                    <strong>{setupCopy('Add your own addon', 'Add your own addon')}</strong>
                    <small>{setupCopy('Any Stremio stream addon link', 'Any Stremio stream addon link')}</small>
                  </button>
                </div>
                {customOpen && (
                  <form className="mk-box-form" onSubmit={(event) => void addCustom(event)}>
                    <label className="setup-field">
                      <span>{setupCopy('Addon link', 'Addon link')}</span>
                      <input
                        type="url" value={customUrl} onChange={(event) => setCustomUrl(event.target.value)}
                        placeholder="https://…/manifest.json" autoComplete="off" spellCheck={false}
                      />
                    </label>
                    {customError && <p className="setup-error" role="alert">{customError}</p>}
                    <div className="mk-box-actions">
                      <button type="submit" className="setup-secondary" disabled={customBusy || !customUrl.trim() || custom.length >= 3}>
                        {customBusy ? setupCopy('Checking…', 'Checking…') : setupCopy('Connect', 'Connect')}
                      </button>
                      {custom.length >= 3 && <small>{setupCopy('Three addons is the limit.', 'Three addons is the limit.')}</small>}
                    </div>
                  </form>
                )}
              </section>
            )}
          </>
        ) : (
          <section className="mk-group">
            <h4>{setupCopy('On, in your order', 'On, in your order')}</h4>
            <div className="mk-grid">
              {enabled.map((id) => {
                const source = MARKETPLACE_SOURCES.find((entry) => entry.id === id);
                if (!source) return null;
                const position = selected.indexOf(id);
                return (
                  <MarketplaceCard
                    key={id} source={source} on position={position}
                    unavailable={unavailable.has(id)}
                    onToggle={() => toggle(id)}
                    onMove={(direction) => move(id, direction)}
                    canMoveUp={position > 0}
                    canMoveDown={position < selected.length - 1}
                  />
                );
              })}
              {enabled.length === 0 && <p className="mk-empty">{setupCopy('Nothing on yet.', 'Nothing on yet.')}</p>}
            </div>
          </section>
        )}
      </div>
    </Modal>
  );
}

// Add-an-indexer form inside the marketplace. The address and key are sealed
// server-side and never shown again; only the name and type render as a card.
function IndexerBoxSheet({ count, onAdd, onDone, type, onType }: {
  count: number;
  onAdd: (type: string, url: string, apiKey: string) => Promise<string | null>;
  onDone: () => void;
  type: string;
  onType: (next: string) => void;
}) {
  const [url, setUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const failure = await onAdd(type, url, apiKey);
    setBusy(false);
    if (failure) setError(failure);
    else { setUrl(''); setApiKey(''); onDone(); }
  }

  return (
    <form className="mk-box-form" onSubmit={(event) => void add(event)}>
      <label className="setup-field">
        <span>{setupCopy('Box type', 'Box type')}</span>
        <select value={type} onChange={(event) => onType(event.target.value)}>
          {INDEXER_BOX_TYPES.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
      </label>
      <label className="setup-field">
        <span>{setupCopy('Address', 'Address')}</span>
        <input
          type="url" value={url} onChange={(event) => setUrl(event.target.value)}
          placeholder="https://box.home:9117" autoComplete="off" spellCheck={false}
        />
      </label>
      <label className="setup-field">
        <span>{setupCopy('API key', 'API key')}</span>
        <input
          type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)}
          placeholder={setupCopy('Your API key', 'Your API key')} autoComplete="off" spellCheck={false}
        />
      </label>
      {error && <p className="setup-error" role="alert">{error}</p>}
      <div className="mk-box-actions">
        <button type="submit" className="setup-secondary" disabled={busy || !url.trim() || !apiKey.trim() || count >= 2}>
          {busy ? setupCopy('Checking…', 'Checking…') : setupCopy('Connect', 'Connect')}
        </button>
        {count >= 2 && <small>{setupCopy('Two boxes is the limit.', 'Two boxes is the limit.')}</small>}
      </div>
    </form>
  );
}
