import { useMemo, useState } from 'react';
import { Modal } from '@/features/setup/shared/Modal';
import { setupCopy } from '@/features/setup/shared/setup-copy';
import { useFeatures } from '@/features/site/site-hooks';
import { INDEXER_BOX_TYPES, type IndexerBoxRef } from '@/features/setup/shared/indexer-boxes';

// The stream marketplace: one sheet to switch sources on or off, order them and
// connect your own indexers. Each source is a card with its logo, what it does
// and a switch; the page only shows a summary and the button that opens this.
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

const KIND_LABEL: Record<MarketplaceSource['kind'], string> = {
  builtin: 'Built-in',
  native: 'Public index',
  community: 'Community',
};

const GROUPS: { kind: MarketplaceSource['kind']; title: string; note: string }[] = [
  { kind: 'builtin', title: 'Built-in search', note: 'Searched from your server' },
  { kind: 'native', title: 'Public indexes', note: 'No account needed' },
  { kind: 'community', title: 'Community addons', note: 'Third-party addons' },
];

function SourceLogo({ source }: { source: MarketplaceSource }) {
  return (
    <span className="mk-logo">
      <img
        src={source.logo} alt=""
        className={source.id === 'knaben' ? 'knaben-logo' : undefined}
        loading="lazy"
        onError={(event) => {
          const parent = event.currentTarget.parentElement;
          if (parent) parent.textContent = source.name.slice(0, 2).toUpperCase();
        }}
      />
    </span>
  );
}

function SourceCard({ source, on, position, total, unavailable, onToggle, onMove }: {
  source: MarketplaceSource;
  on: boolean;
  position: number;
  total: number;
  unavailable: boolean;
  onToggle: () => void;
  onMove: (direction: -1 | 1) => void;
}) {
  return (
    <article className={`mk-card${on ? ' is-on' : ''}${unavailable ? ' is-blocked' : ''}`}>
      <div className="mk-card-top">
        <SourceLogo source={source} />
        <div className="mk-card-body">
          <p className="mk-card-name">
            <strong data-i18n-preserve>{source.name}</strong>
            <em className="mk-badge">{setupCopy(KIND_LABEL[source.kind], KIND_LABEL[source.kind])}</em>
          </p>
          <p className="mk-card-desc">
            {unavailable ? setupCopy('Blocked from this server', 'Blocked from this server') : source.desc}
          </p>
        </div>
        <button
          type="button" role="switch" aria-checked={on} aria-label={source.name}
          className={`mk-switch${on ? ' is-on' : ''}`}
          disabled={!on && unavailable}
          onClick={onToggle}
        >
          <span className="mk-switch-dot" />
          <span className="mk-switch-text">
            {on ? setupCopy('On', 'On') : unavailable ? setupCopy('Blocked', 'Blocked') : setupCopy('Off', 'Off')}
          </span>
        </button>
      </div>
      {on && (
        <div className="mk-card-foot">
          <span className="mk-rank">{setupCopy('Priority', 'Priority')} {position + 1}</span>
          <span className="mk-order">
            <button type="button" className="mk-order-btn" aria-label={`Move ${source.name} earlier`} disabled={position === 0} onClick={() => onMove(-1)}>↑</button>
            <button type="button" className="mk-order-btn" aria-label={`Move ${source.name} later`} disabled={position >= total - 1} onClick={() => onMove(1)}>↓</button>
          </span>
        </div>
      )}
    </article>
  );
}

export function StreamMarketplaceModal({
  open, onClose, selected, onChange, boxes, onAddBox, onRemoveBox,
  custom = [], onAddCustom, onRemoveCustom,
  searchBuiltIn = true, onSearchBuiltIn, onBoxOptionProp,
}: {
  open: boolean;
  onClose: () => void;
  selected: string[];
  onChange: (next: string[]) => void;
  boxes: IndexerBoxRef[];
  onAddBox: (type: string, url: string, apiKey: string) => Promise<string | null>;
  onRemoveBox: (id: string) => void;
  custom?: { id: string; name: string }[];
  onAddCustom?: (url: string) => Promise<string | null>;
  onRemoveCustom?: (id: string) => void;
  searchBuiltIn?: boolean;
  onSearchBuiltIn?: (next: boolean) => void;
  onBoxOptionProp?: (id: string, patch: { fallbackOnly?: boolean; hideRepeated?: boolean }) => void;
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

  const needle = query.trim().toLowerCase();
  const matches = (source: MarketplaceSource) => !needle
    || source.name.toLowerCase().includes(needle)
    || source.desc.toLowerCase().includes(needle);

  const grouped = useMemo(() => GROUPS.map((group) => ({
    ...group,
    items: MARKETPLACE_SOURCES.filter((source) => source.kind === group.kind && matches(source)),
  })).filter((group) => group.items.length > 0), [needle]);

  const enabled = selected.slice();

  return (
    <Modal
      open={open}
      title={setupCopy('Stream sources', 'Stream sources')}
      subtitle={setupCopy('Switch sources on, order them, or connect your own.', 'Switch sources on, order them, or connect your own.')}
      onClose={onClose}
      style={{ maxWidth: 720 }}
    >
      <div className="mk-sheet">
        <div className="mk-toolbar">
          <label className="mk-search">
            <span aria-hidden="true">⌕</span>
            <input
              type="search" value={query} onChange={(event) => setQuery(event.target.value)}
              placeholder={setupCopy('Search sources', 'Search sources')}
              aria-label={setupCopy('Search sources', 'Search sources')} autoComplete="off"
            />
          </label>
          <div className="mk-tabs" role="group">
            <button type="button" className={tab === 'all' ? 'is-on' : ''} onClick={() => setTab('all')}>
              {setupCopy('All', 'All')} <b>{MARKETPLACE_SOURCES.length + boxes.length + custom.length}</b>
            </button>
            <button type="button" className={tab === 'on' ? 'is-on' : ''} onClick={() => setTab('on')}>
              {setupCopy('On', 'On')} <b>{selected.length}</b>
            </button>
          </div>
        </div>

        {onSearchBuiltIn && (
          <label className="mk-builtin">
            <span className="mk-builtin-copy">
              <strong>{setupCopy('Search built-in indexers', 'Search built-in indexers')}</strong>
              <small>{setupCopy('Turn off to search only your own addons and boxes.', 'Turn off to search only your own addons and boxes.')}</small>
            </span>
            <button
              type="button" role="switch" aria-checked={searchBuiltIn} aria-label={setupCopy('Search built-in indexers', 'Search built-in indexers')}
              className={`mk-switch${searchBuiltIn ? ' is-on' : ''}`}
              onClick={() => onSearchBuiltIn(!searchBuiltIn)}
            >
              <span className="mk-switch-dot" />
              <span className="mk-switch-text">{searchBuiltIn ? setupCopy('On', 'On') : setupCopy('Off', 'Off')}</span>
            </button>
          </label>
        )}

        {tab === 'all' ? (
          <>
            {grouped.map((group) => (
              <section className="mk-group" key={group.kind}>
                <header className="mk-group-head">
                  <h4>{setupCopy(group.title, group.title)}</h4>
                  <span>{setupCopy(group.note, group.note)}</span>
                </header>
                <div className="mk-grid">
                  {group.items.map((source) => {
                    const position = selected.indexOf(source.id);
                    return (
                      <SourceCard
                        key={source.id} source={source} on={position > -1} position={position}
                        total={selected.length} unavailable={unavailable.has(source.id)}
                        onToggle={() => toggle(source.id)} onMove={(direction) => move(source.id, direction)}
                      />
                    );
                  })}
                </div>
              </section>
            ))}

            <section className="mk-group">
              <header className="mk-group-head">
                <h4>{setupCopy('Your indexer boxes', 'Your indexer boxes')}</h4>
                <span>{setupCopy('Jackett, Prowlarr, NZBHydra, Newznab', 'Jackett, Prowlarr, NZBHydra, Newznab')}</span>
              </header>
              <div className="mk-grid">
                {boxes.map((box) => {
                  const position = selected.indexOf(box.id);
                  const on = position > -1;
                  return (
                    <article className={`mk-card mk-box-card${on ? ' is-on' : ''}`} key={box.id}>
                      <div className="mk-card-top">
                        <span className="mk-logo mk-logo-glyph" aria-hidden="true">⚙</span>
                        <div className="mk-card-body">
                          <p className="mk-card-name">
                            <strong data-i18n-preserve>{box.name}</strong>
                            <em className="mk-badge">{box.type}</em>
                          </p>
                          <p className="mk-card-desc">{setupCopy('Your own indexer', 'Your own indexer')}</p>
                        </div>
                        <div className="mk-box-controls">
                          <button
                            type="button" role="switch" aria-checked={on} aria-label={box.name}
                            className={`mk-switch${on ? ' is-on' : ''}`} onClick={() => toggle(box.id)}
                          >
                            <span className="mk-switch-dot" />
                            <span className="mk-switch-text">{on ? setupCopy('On', 'On') : setupCopy('Off', 'Off')}</span>
                          </button>
                          <button type="button" className="mk-icon-btn" aria-label={`Remove ${box.name}`} onClick={() => onRemoveBox(box.id)}>✕</button>
                        </div>
                      </div>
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
                  );
                })}
                <button type="button" className="mk-add" onClick={() => { setBoxType('newznab'); setBoxOpen(true); }}>
                  <span className="mk-add-icon" aria-hidden="true">＋</span>
                  <span className="mk-add-copy">
                    <strong>{setupCopy('Add newznab indexer', 'Add newznab indexer')}</strong>
                    <small>{setupCopy('Any Newznab or Torznab endpoint, including NZBHydra', 'Any Newznab or Torznab endpoint, including NZBHydra')}</small>
                  </span>
                </button>
                <button type="button" className="mk-add" onClick={() => { setBoxType('prowlarr'); setBoxOpen(true); }}>
                  <span className="mk-add-icon" aria-hidden="true">＋</span>
                  <span className="mk-add-copy">
                    <strong>{setupCopy('Add your indexer', 'Add your indexer')}</strong>
                    <small>{setupCopy('Jackett, Prowlarr, NZBHydra, Torznab, Newznab', 'Jackett, Prowlarr, NZBHydra, Torznab, Newznab')}</small>
                  </span>
                </button>
              </div>
              {boxOpen && (
                <IndexerBoxSheet type={boxType} onType={setBoxType} onAdd={onAddBox} count={boxes.length} onDone={() => setBoxOpen(false)} />
              )}
            </section>

            {onAddCustom && (
              <section className="mk-group">
                <header className="mk-group-head">
                  <h4>{setupCopy('Your own addons', 'Your own addons')}</h4>
                  <span>{setupCopy('Any Stremio addon link', 'Any Stremio addon link')}</span>
                </header>
                <div className="mk-grid">
                  {custom.map((row) => {
                    const position = selected.indexOf(row.id);
                    const on = position > -1;
                    return (
                      <article className={`mk-card${on ? ' is-on' : ''}`} key={row.id}>
                        <div className="mk-card-top">
                          <span className="mk-logo mk-logo-glyph" aria-hidden="true">⚡</span>
                          <div className="mk-card-body">
                            <p className="mk-card-name"><strong data-i18n-preserve>{row.name}</strong></p>
                            <p className="mk-card-desc">{setupCopy('Your own addon', 'Your own addon')}</p>
                          </div>
                          <div className="mk-box-controls">
                            <button
                              type="button" role="switch" aria-checked={on} aria-label={row.name}
                              className={`mk-switch${on ? ' is-on' : ''}`} onClick={() => toggle(row.id)}
                            >
                              <span className="mk-switch-dot" />
                              <span className="mk-switch-text">{on ? setupCopy('On', 'On') : setupCopy('Off', 'Off')}</span>
                            </button>
                            <button type="button" className="mk-icon-btn" aria-label={`Remove ${row.name}`} onClick={() => onRemoveCustom?.(row.id)}>✕</button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                  <button type="button" className="mk-add" onClick={() => setCustomOpen((value) => !value)}>
                    <span className="mk-add-icon" aria-hidden="true">＋</span>
                    <span className="mk-add-copy">
                      <strong>{setupCopy('Add your own addon', 'Add your own addon')}</strong>
                      <small>{setupCopy('Any Stremio addon link', 'Any Stremio addon link')}</small>
                    </span>
                  </button>
                </div>
                {customOpen && (
                  <form className="mk-form" onSubmit={(event) => void addCustom(event)}>
                    <label className="mk-field">
                      <span>{setupCopy('Addon link', 'Addon link')}</span>
                      <input
                        type="url" value={customUrl} onChange={(event) => setCustomUrl(event.target.value)}
                        placeholder="https://…/manifest.json" autoComplete="off" spellCheck={false}
                      />
                    </label>
                    {customError && <p className="setup-error" role="alert">{customError}</p>}
                    <div className="mk-form-actions">
                      <button type="submit" className="setup-primary" disabled={customBusy || !customUrl.trim() || custom.length >= 3}>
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
            <header className="mk-group-head">
              <h4>{setupCopy('On, in your order', 'On, in your order')}</h4>
              <span>{setupCopy('Runs after your owned copy', 'Runs after your owned copy')}</span>
            </header>
            <div className="mk-grid">
              {enabled.map((id) => {
                const source = MARKETPLACE_SOURCES.find((entry) => entry.id === id);
                if (!source) return null;
                const position = selected.indexOf(id);
                return (
                  <SourceCard
                    key={id} source={source} on position={position} total={selected.length}
                    unavailable={unavailable.has(id)}
                    onToggle={() => toggle(id)} onMove={(direction) => move(id, direction)}
                  />
                );
              })}
              {enabled.length === 0 && (
                <p className="mk-empty">{setupCopy('Nothing on yet.', 'Nothing on yet.')}</p>
              )}
            </div>
          </section>
        )}
      </div>
    </Modal>
  );
}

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
    <form className="mk-form" onSubmit={(event) => void add(event)}>
      <label className="mk-field">
        <span>{setupCopy('Box type', 'Box type')}</span>
        <select value={type} onChange={(event) => onType(event.target.value)}>
          {INDEXER_BOX_TYPES.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
      </label>
      <label className="mk-field">
        <span>{setupCopy('Address', 'Address')}</span>
        <input
          type="url" value={url} onChange={(event) => setUrl(event.target.value)}
          placeholder="https://box.home:9117" autoComplete="off" spellCheck={false}
        />
      </label>
      <label className="mk-field">
        <span>{setupCopy('API key', 'API key')}</span>
        <input
          type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)}
          placeholder={setupCopy('Your API key', 'Your API key')} autoComplete="off" spellCheck={false}
        />
      </label>
      {error && <p className="setup-error" role="alert">{error}</p>}
      <div className="mk-form-actions">
        <button type="submit" className="setup-primary" disabled={busy || !url.trim() || !apiKey.trim() || count >= 2}>
          {busy ? setupCopy('Checking…', 'Checking…') : setupCopy('Connect', 'Connect')}
        </button>
        {count >= 2 && <small>{setupCopy('Two boxes is the limit.', 'Two boxes is the limit.')}</small>}
      </div>
    </form>
  );
}
