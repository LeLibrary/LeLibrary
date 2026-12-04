import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Modal } from '@/features/setup/shared/Modal';
import { toast } from '@/features/setup/shared/Toast';
import { setupCopy } from '@/features/setup/shared/setup-copy';
import { useFeatures } from '@/features/site/site-hooks';
import { INDEXER_BOX_TYPES, type IndexerBoxRef } from '@/features/setup/shared/indexer-boxes';

// Stream settings: one ordered list, with the accounts and behaviour rules in
// their own tabs. A source is never shown twice (the old sheet printed it once
// in "Your priority" and again as a card below), and every configuration form
// lives in one predictable place.
export interface MarketplaceSource {
  id: string;
  name: string;
  logo: string;
  desc: string;
  kind: 'native' | 'community' | 'usenet';
}

export const MARKETPLACE_SOURCES: MarketplaceSource[] = [
  { id: 'piratebay', name: 'The Pirate Bay', logo: '/addon-logos/tpb.svg', desc: 'The largest public torrent index.', kind: 'native' },
  { id: 'therarbg', name: 'TheRARBG', logo: '/addon-logos/therarbg.png', desc: 'Movies and series from the RARBG successor index.', kind: 'native' },
  { id: 'yts', name: 'YTS', logo: '/addon-logos/yts.svg', desc: 'Movie releases in many qualities.', kind: 'native' },
  { id: 'limetorrents', name: 'LimeTorrents', logo: '/addon-logos/limetorrents.png', desc: 'Long-running public torrent index.', kind: 'native' },
  { id: 'bitdig', name: 'BitTorrent DHT', logo: '/addon-logos/btdig.png', desc: 'Searches the DHT itself for releases smaller trackers miss.', kind: 'native' },
  { id: 'torrentdownloads', name: 'TorrentDownloads', logo: '/addon-logos/torrentdownloads.png', desc: 'Public index with older and niche releases.', kind: 'native' },
  { id: 'nyaa', name: 'Nyaa', logo: '/addon-logos/nyaa.png', desc: 'Anime-focused public index.', kind: 'native' },
  { id: 'knaben', name: 'KNABEN', logo: '/addon-logos/knaben.png', desc: 'Public torrent index, resolved through your debrid account.', kind: 'native' },
  { id: 'torrentio', name: 'Torrentio', logo: 'https://cdn.brandfetch.io/idmo5AU-sJ/w/204/h/185/theme/dark/logo.png?c=1dxbfHSJFAPEGdCLU4o5B', desc: 'Broad torrent and debrid coverage.', kind: 'community' },
  { id: 'comet', name: 'Comet', logo: '/addon-logos/comet.png', desc: 'Fast curated debrid results.', kind: 'community' },
  { id: 'meteor', name: 'Meteor', logo: '/addon-logos/meteor.png', desc: 'Torrent and debrid streams, plus Usenet with TorBox Pro.', kind: 'community' },
  { id: 'mediafusion', name: 'MediaFusion', logo: '/addon-logos/mediafusion.png', desc: 'Movies, series and anime coverage.', kind: 'community' },
  { id: 'jackettio', name: 'Jackettio', logo: '/addon-logos/jackettio.png', desc: 'Extra tracker results through debrid.', kind: 'community' },
  { id: 'easynewsplus', name: 'Easynews+', logo: '/addon-logos/easynews.png', desc: 'Searches your Easynews account and plays its Usenet streams. No debrid needed.', kind: 'usenet' },
  { id: 'easynewspp', name: 'Easynews++', logo: '/addon-logos/easynews.png', desc: 'Easynews with strict title matching, quality sorting and language tags.', kind: 'usenet' },
];

const KIND_LABEL: Record<MarketplaceSource['kind'], string> = {
  native: 'Public index',
  community: 'Community',
  usenet: 'Usenet',
};

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'native', label: 'Public' },
  { id: 'community', label: 'Community' },
  { id: 'usenet', label: 'Usenet' },
] as const;

// A selected id can be a marketplace source, an indexer box or one of the
// user's own addons. All three hold a real place in the play order, so every
// one needs a row: hiding the box/addon rows used to make the arrows reorder an
// array different from the one on screen.
export interface DisplaySource {
  id: string;
  name: string;
  logo: string;
  desc: string;
  kind: MarketplaceSource['kind'] | 'box' | 'custom';
}

export function sourceLookup(
  boxes: { id: string; name: string }[],
  custom: { id: string; name: string }[],
): Map<string, DisplaySource> {
  const lookup = new Map<string, DisplaySource>();
  for (const source of MARKETPLACE_SOURCES) lookup.set(source.id, source);
  for (const box of boxes) lookup.set(box.id, {
    id: box.id, name: box.name, logo: '/addon-logos/jackettio.png', desc: box.name, kind: 'box',
  });
  for (const addon of custom) lookup.set(addon.id, {
    id: addon.id, name: addon.name, logo: '/addon-logos/mediafusion.png', desc: addon.name, kind: 'custom',
  });
  return lookup;
}

export function displayRows(selected: string[], lookup: Map<string, DisplaySource>): DisplaySource[] {
  return selected.map((id) => lookup.get(id)).filter((row): row is DisplaySource => Boolean(row));
}

export function moveId(ids: string[], id: string, direction: -1 | 1): string[] {
  const index = ids.indexOf(id);
  const next = index + direction;
  if (index < 0 || next < 0 || next >= ids.length) return ids;
  const copy = ids.slice();
  copy.splice(index, 1);
  copy.splice(next, 0, id);
  return copy;
}

// Pure toggle rule: a Usenet source without a saved login never enters the
// ordered list directly; it becomes a pending source and the UI moves to
// Accounts. Everything else toggles as before.
export function toggleSelection(
  selected: string[],
  id: string,
  source: MarketplaceSource | undefined,
  hasLogin: boolean,
): { selected: string[]; pending: string | null } {
  if (!selected.includes(id) && source?.kind === 'usenet' && !hasLogin) {
    return { selected, pending: id };
  }
  return {
    selected: selected.includes(id) ? selected.filter((kept) => kept !== id) : [...selected, id],
    pending: null,
  };
}

export function offSources(selected: string[], filter: string, needle: string): MarketplaceSource[] {
  const query = needle.trim().toLowerCase();
  return MARKETPLACE_SOURCES
    .filter((source) => !selected.includes(source.id))
    .filter((source) => filter === 'all' || source.kind === filter)
    .filter((source) => !query || `${source.name} ${source.desc}`.toLowerCase().includes(query));
}

function SourceLogo({ source }: { source: DisplaySource }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="sm-logo">
      {failed
        ? <span aria-hidden="true">{source.name.slice(0, 2).toUpperCase()}</span>
        : <img src={source.logo} alt="" loading="lazy"
            className={source.id === 'knaben' ? 'knaben-logo' : undefined}
            onError={() => setFailed(true)} />}
    </span>
  );
}

function StreamRow({ source, rank, on, blocked, needsLogin, onToggle, onMove, first, last, detail, onDetail }: {
  source: DisplaySource;
  rank?: number;
  on: boolean;
  blocked: boolean;
  needsLogin?: boolean;
  onToggle: () => void;
  onMove?: (direction: -1 | 1) => void;
  first?: boolean;
  last?: boolean;
  detail?: boolean;
  onDetail?: () => void;
}) {
  return (
    <div className={`sm-row${on ? ' is-on' : ''}${rank === 1 ? ' is-pinned' : ''}`}>
      {rank !== undefined
        ? <span className="sm-rank" aria-hidden="true">{rank}</span>
        : <span className="sm-rank sm-rank-empty" aria-hidden="true">·</span>}
      <SourceLogo source={source} />
      <span className="sm-copy">
        <strong data-i18n-preserve>{source.name}</strong>
        <small>
          {setupCopy(source.desc, source.desc)}
          {needsLogin && <span className="sm-needs">{setupCopy('Needs login', 'Needs login')}</span>}
        </small>
      </span>
      <span className="sm-actions">
        {onMove && (
          <>
            <button type="button" className="sm-icon" aria-label={`Move ${source.name} earlier`} disabled={first} onClick={() => onMove(-1)}>↑</button>
            <button type="button" className="sm-icon" aria-label={`Move ${source.name} later`} disabled={last} onClick={() => onMove(1)}>↓</button>
          </>
        )}
        {onDetail && (
          <button type="button" className={`sm-icon${detail ? ' is-on' : ''}`} aria-label={`Details for ${source.name}`} aria-expanded={detail} onClick={onDetail}>⋯</button>
        )}
        <button
          type="button" role="switch" aria-checked={on} aria-label={source.name}
          className={`sm-switch${on ? ' is-on' : ''}`} disabled={!on && blocked} onClick={onToggle}
        >
          <span />
        </button>
      </span>
    </div>
  );
}

export function StreamMarketplaceModal({
  open, onClose, selected, onChange, boxes, onAddBox, onRemoveBox,
  custom = [], onAddCustom, onRemoveCustom, onBoxOptionProp, easynews, rules, initialTab = 'sources',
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
  onBoxOptionProp?: (id: string, patch: { fallbackOnly?: boolean; hideRepeated?: boolean }) => void;
  // The sealed Easynews login that Easynews+ / Easynews++ are built from.
  easynews?: { user: string; onSave: (user: string, password: string) => void };
  // Behaviour controls are rendered here instead of cluttering the accordion.
  rules?: ReactNode;
  initialTab?: 'sources' | 'accounts' | 'rules';
}) {
  const [tab, setTab] = useState<'sources' | 'accounts' | 'rules'>('sources');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<string>('all');
  const [detail, setDetail] = useState<string | null>(null);
  const [newsUser, setNewsUser] = useState(easynews?.user ?? '');
  const [newsPass, setNewsPass] = useState('');
  const [newsSaved, setNewsSaved] = useState(false);
  const [boxOpen, setBoxOpen] = useState(false);
  const [boxType, setBoxType] = useState<string>('prowlarr');
  const [customOpen, setCustomOpen] = useState(false);
  const [customUrl, setCustomUrl] = useState('');
  const [customBusy, setCustomBusy] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);
  // Picking a Usenet source without a saved login sends the person to Accounts
  // and remembers the source; a successful save turns it on automatically.
  const [pendingUsenet, setPendingUsenet] = useState<string | null>(null);
  const easynewsUserRef = useRef<HTMLInputElement | null>(null);
  const unavailable = new Set(useFeatures()?.unavailableStreamAddons ?? []);
  const onBoxOption = onBoxOptionProp ?? (() => undefined);
  const usenetNeedsLogin = Boolean(easynews) && !easynews?.user;

  // Reflect a restored draft or a switched setup when the sheet opens. The
  // saved user also changes right after Save, so it must not drive this.
  useEffect(() => {
    if (open) setTab(initialTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    setNewsUser(easynews?.user ?? '');
    setNewsPass('');
    setNewsSaved(false);
    setPendingUsenet(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (tab !== 'accounts' || !pendingUsenet) return;
    const timer = window.setTimeout(() => easynewsUserRef.current?.focus(), 50);
    return () => window.clearTimeout(timer);
  }, [tab, pendingUsenet]);

  const byId = useMemo(() => new Map(MARKETPLACE_SOURCES.map((source) => [source.id, source])), []);
  const lookup = useMemo(() => sourceLookup(boxes, custom), [boxes, custom]);
  const needle = query.trim().toLowerCase();
  const allEnabled = displayRows(selected, lookup);
  const enabled = allEnabled
    .filter((row) => filter === 'all' || row.kind === filter)
    .filter((row) => !needle || `${row.name} ${row.desc}`.toLowerCase().includes(needle));
  const off = offSources(selected, filter, query);
  const kindCount = (id: string) => {
    const offRows = MARKETPLACE_SOURCES.filter((source) => !selected.includes(source.id));
    if (id === 'all') return allEnabled.length + offRows.length;
    return allEnabled.filter((row) => row.kind === id).length + offRows.filter((source) => source.kind === id).length;
  };

  function toggle(id: string) {
    const result = toggleSelection(selected, id, byId.get(id), !usenetNeedsLogin);
    if (result.pending) {
      setPendingUsenet(result.pending);
      setTab('accounts');
      toast(setupCopy('Sign in to Easynews to use this Usenet source.', 'Sign in to Easynews to use this Usenet source.'));
      return;
    }
    if (result.selected !== selected) onChange(result.selected);
  }

  function move(id: string, direction: -1 | 1) {
    const next = moveId(selected, id, direction);
    if (next !== selected) onChange(next);
  }

  function saveEasynews() {
    if (!easynews) return;
    const user = newsUser.trim();
    const pass = newsPass.trim();
    easynews.onSave(user, pass);
    setNewsPass('');
    setNewsSaved(true);
    if (pendingUsenet && user && (pass || easynews.user)) {
      const id = pendingUsenet;
      setPendingUsenet(null);
      if (!selected.includes(id)) onChange([...selected, id]);
      setTab('sources');
      toast(setupCopy('Easynews login saved and the source is on.', 'Easynews login saved and the source is on.'));
    } else {
      toast(setupCopy('Easynews login saved', 'Easynews login saved'));
    }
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

  if (!open) return null;

  const onCount = selected.length;

  return (
    <div className="sm-backdrop" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="sm-modal" role="dialog" aria-modal="true" aria-label={setupCopy('Stream settings', 'Stream settings')}>
        <header className="sm-head">
          <div>
            <span className="sm-kicker">{setupCopy('Play order', 'Play order')}</span>
            <h2>{setupCopy('Stream settings', 'Stream settings')}</h2>
          </div>
          <button type="button" className="sm-close" aria-label={setupCopy('Close', 'Close')} onClick={onClose}>✕</button>
        </header>

        <nav className="sm-tabs" aria-label={setupCopy('Stream settings sections', 'Stream settings sections')}>
          {(['sources', 'accounts', 'rules'] as const).map((id) => (
            <button type="button" key={id} className={tab === id ? 'is-on' : ''} onClick={() => setTab(id)}>
              {setupCopy(id === 'sources' ? 'Sources' : id === 'accounts' ? 'Accounts' : 'Rules',
                id === 'sources' ? 'Sources' : id === 'accounts' ? 'Accounts' : 'Rules')}
              {id === 'sources' && onCount > 0 && <b>{onCount}</b>}
            </button>
          ))}
        </nav>

        <div className="sm-body">
          {tab === 'sources' && (
            <>
              <div className="sm-toolbar">
                <label className="sm-search">
                  <span aria-hidden="true">⌕</span>
                  <input
                    type="search" value={query} onChange={(event) => setQuery(event.target.value)}
                    placeholder={setupCopy('Search sources', 'Search sources')} aria-label={setupCopy('Search sources', 'Search sources')}
                    autoComplete="off"
                  />
                </label>
                <div className="sm-chips">
                  {FILTERS.map((entry) => (
                    <button type="button" key={entry.id} className={filter === entry.id ? 'is-on' : ''} onClick={() => setFilter(entry.id)}>
                      {setupCopy(entry.label, entry.label)}
                      <b>{kindCount(entry.id)}</b>
                    </button>
                  ))}
                </div>
              </div>
              <p className="sm-note">
                {setupCopy(
                  'Your cloud copy always plays first. Everything enabled below runs in this order.',
                  'Your cloud copy always plays first. Everything enabled below runs in this order.',
                )}
              </p>

              <div className="sm-row is-pinned">
                <span className="sm-rank" aria-hidden="true">1</span>
                <span className="sm-logo is-cloud" aria-hidden="true">☁</span>
                <span className="sm-copy">
                  <strong>{setupCopy('Your cloud copy', 'Your cloud copy')}</strong>
                  <small>{setupCopy('Instantly available from your debrid library', 'Instantly available from your debrid library')}</small>
                </span>
                <span className="sm-tag">{setupCopy('Always first', 'Always first')}</span>
              </div>

              <div className="sm-list">
                {enabled.map((source, index) => (
                  <div key={source.id}>
                    <StreamRow
                      source={source} rank={index + 2} on
                      blocked={unavailable.has(source.id)} needsLogin={source.kind === 'usenet' && usenetNeedsLogin}
                      onToggle={() => toggle(source.id)}
                      onMove={(direction) => move(source.id, direction)}
                      first={index === 0} last={index === enabled.length - 1}
                      detail={byId.has(source.id) && detail === source.id}
                      {...(byId.has(source.id) ? { onDetail: () => setDetail(detail === source.id ? null : source.id) } : {})}
                    />
                    {byId.has(source.id) && detail === source.id && (
                      <div className="sm-detail">
                        <strong>{source.name}</strong> · {setupCopy(KIND_LABEL[source.kind as MarketplaceSource['kind']], KIND_LABEL[source.kind as MarketplaceSource['kind']])}
                        <br />{setupCopy(source.desc, source.desc)}{' '}
                        {setupCopy(
                          'Streams are reformatted with your chosen preset and checked before the list is capped.',
                          'Streams are reformatted with your chosen preset and checked before the list is capped.',
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="sm-divider"><span>{setupCopy('Off · turn on to add to the order', 'Off · turn on to add to the order')}</span></div>
              <div className="sm-off">
                {off.map((source) => (
                  <StreamRow
                    key={source.id} source={source} on={false} blocked={unavailable.has(source.id)}
                    needsLogin={source.kind === 'usenet' && usenetNeedsLogin}
                    onToggle={() => toggle(source.id)}
                  />
                ))}
                {off.length === 0 && <p className="sm-note">{setupCopy('All sources are on.', 'All sources are on.')}</p>}
              </div>
            </>
          )}

          {tab === 'accounts' && (
            <div className="sm-accounts">
              {easynews && (
                <article className="sm-account-card">
                  <span className="sm-account-icon" aria-hidden="true">📰</span>
                  <div>
                    <h3>{setupCopy('Easynews login', 'Easynews login')}</h3>
                    {pendingUsenet && (
                      <p className="sm-callout" role="status">
                        {setupCopy(
                          'Sign in to Easynews to finish adding this Usenet source. Saving the login turns it on.',
                          'Sign in to Easynews to finish adding this Usenet source. Saving the login turns it on.',
                        )}
                      </p>
                    )}
                    <p>
                      {setupCopy(
                        'Easynews+ and Easynews++ search your Easynews account directly, so they need no debrid provider.',
                        'Easynews+ and Easynews++ search your Easynews account directly, so they need no debrid provider.',
                      )}
                    </p>
                    <div className="sm-fields">
                      <label className="sm-field">
                        <span>{setupCopy('Username', 'Username')}</span>
                        <input ref={easynewsUserRef} type="text" value={newsUser} onChange={(event) => { setNewsUser(event.target.value); setNewsSaved(false); }} autoComplete="username" spellCheck={false} />
                      </label>
                      <label className="sm-field">
                        <span>{setupCopy('Password', 'Password')}</span>
                        <input type="password" value={newsPass} onChange={(event) => { setNewsPass(event.target.value); setNewsSaved(false); }} autoComplete="current-password"
                          placeholder={easynews.user ? setupCopy('Saved. Type it again to change it.', 'Saved. Type it again to change it.') : ''} />
                      </label>
                      <button type="button" className="sm-primary" disabled={!newsUser.trim() || (!newsPass.trim() && !easynews.user)} onClick={saveEasynews}>
                        {newsSaved ? setupCopy('Saved ✓', 'Saved ✓') : setupCopy('Save login', 'Save login')}
                      </button>
                    </div>
                    <p className="sm-hint">
                      {setupCopy(
                        'Stored sealed with your setup and never shown again.',
                        'Stored sealed with your setup and never shown again.',
                      )}
                    </p>
                  </div>
                </article>
              )}

              <article className="sm-account-card">
                <span className="sm-account-icon" aria-hidden="true">⚙️</span>
                <div>
                  <h3>{setupCopy('Your indexer boxes', 'Your indexer boxes')}</h3>
                  <p>{setupCopy('Jackett, Prowlarr, NZBHydra, Newznab', 'Jackett, Prowlarr, NZBHydra, Newznab')}</p>
                  <div className="sm-mini-list">
                    {boxes.map((box) => (
                      <div className="sm-mini-row" key={box.id}>
                        <strong data-i18n-preserve>{box.name}</strong>
                        <small>{box.type}</small>
                        <label><input type="checkbox" checked={box.fallbackOnly === true} onChange={(event) => onBoxOption(box.id, { fallbackOnly: event.target.checked })} />
                          {setupCopy('Fallback only', 'Fallback only')}</label>
                        <label><input type="checkbox" checked={box.hideRepeated === true} onChange={(event) => onBoxOption(box.id, { hideRepeated: event.target.checked })} />
                          {setupCopy('Hide repeats', 'Hide repeats')}</label>
                        <button type="button" className="sm-ghost" aria-label={`Remove ${box.name}`} onClick={() => onRemoveBox(box.id)}>✕</button>
                      </div>
                    ))}
                  </div>
                  <div className="sm-fields">
                    <button type="button" className="sm-ghost" onClick={() => { setBoxType('newznab'); setBoxOpen(true); }}>
                      {setupCopy('Add newznab indexer', 'Add newznab indexer')}
                    </button>
                    <button type="button" className="sm-ghost" onClick={() => { setBoxType('prowlarr'); setBoxOpen(true); }}>
                      {setupCopy('Add your indexer', 'Add your indexer')}
                    </button>
                  </div>
                  {boxOpen && <IndexerBoxSheet type={boxType} onType={setBoxType} onAdd={onAddBox} count={boxes.length} onDone={() => setBoxOpen(false)} />}
                </div>
              </article>

              {onAddCustom && (
                <article className="sm-account-card">
                  <span className="sm-account-icon" aria-hidden="true">⚡</span>
                  <div>
                    <h3>{setupCopy('Your own addons', 'Your own addons')}</h3>
                    <p>{setupCopy('Any Stremio addon link', 'Any Stremio addon link')}</p>
                    <div className="sm-mini-list">
                      {custom.map((row) => (
                        <div className="sm-mini-row" key={row.id}>
                          <strong data-i18n-preserve>{row.name}</strong>
                          <button type="button" className="sm-ghost" aria-label={`Remove ${row.name}`} onClick={() => onRemoveCustom?.(row.id)}>✕</button>
                        </div>
                      ))}
                    </div>
                    <button type="button" className="sm-ghost" onClick={() => setCustomOpen((value) => !value)}>
                      {setupCopy('Add your own addon', 'Add your own addon')}
                    </button>
                    {customOpen && (
                      <form className="sm-form" onSubmit={(event) => void addCustom(event)}>
                        <label className="sm-field">
                          <span>{setupCopy('Addon link', 'Addon link')}</span>
                          <input type="url" value={customUrl} onChange={(event) => setCustomUrl(event.target.value)} placeholder="https://…/manifest.json" autoComplete="off" spellCheck={false} />
                        </label>
                        {customError && <p className="setup-error" role="alert">{customError}</p>}
                        <div className="sm-fields">
                          <button type="submit" className="sm-primary" disabled={customBusy || !customUrl.trim() || custom.length >= 3}>
                            {customBusy ? setupCopy('Checking…', 'Checking…') : setupCopy('Connect', 'Connect')}
                          </button>
                          {custom.length >= 3 && <small>{setupCopy('Three addons is the limit.', 'Three addons is the limit.')}</small>}
                        </div>
                      </form>
                    )}
                  </div>
                </article>
              )}
            </div>
          )}

          {tab === 'rules' && <div className="sm-rules">{rules}</div>}
        </div>

        <footer className="sm-footer">
          <span>
            {`${setupCopy('Playing', 'Playing')}: ${setupCopy('Your cloud copy', 'Your cloud copy')} → ${onCount} ${setupCopy('sources', 'sources')}`}
          </span>
          <button type="button" className="sm-primary" onClick={onClose}>{setupCopy('Done', 'Done')}</button>
        </footer>
      </section>
    </div>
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
    <form className="sm-form" onSubmit={(event) => void add(event)}>
      <label className="sm-field">
        <span>{setupCopy('Box type', 'Box type')}</span>
        <select value={type} onChange={(event) => onType(event.target.value)}>
          {INDEXER_BOX_TYPES.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
      </label>
      <label className="sm-field">
        <span>{setupCopy('Address', 'Address')}</span>
        <input type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://box.home:9117" autoComplete="off" spellCheck={false} />
      </label>
      <label className="sm-field">
        <span>{setupCopy('API key', 'API key')}</span>
        <input type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={setupCopy('Your API key', 'Your API key')} autoComplete="off" spellCheck={false} />
      </label>
      {error && <p className="setup-error" role="alert">{error}</p>}
      <div className="sm-fields">
        <button type="submit" className="sm-primary" disabled={busy || !url.trim() || !apiKey.trim() || count >= 2}>
          {busy ? setupCopy('Checking…', 'Checking…') : setupCopy('Connect', 'Connect')}
        </button>
        {count >= 2 && <small>{setupCopy('Two boxes is the limit.', 'Two boxes is the limit.')}</small>}
      </div>
    </form>
  );
}
