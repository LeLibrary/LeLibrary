import { useState } from 'react';
import { INDEXER_BOX_TYPES } from '@/features/setup/shared/indexer-boxes';

// Add-your-own indexer box form (Jackett / Prowlarr / Torznab / Newznab).
// The address and API key are sealed server-side and never shown again;
// only the name and type render in the Sources list above.
export function IndexerBoxesSection({ count, onAdd }: {
  count: number;
  onAdd: (type: string, url: string, apiKey: string) => Promise<string | null>;
}) {
  const [type, setType] = useState<string>('prowlarr');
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
    else { setUrl(''); setApiKey(''); }
  }

  return (
    <form className="custom-addon-add" onSubmit={(event) => void add(event)}>
      <div>
        <strong>Add your indexer box</strong>
        <small>Paste your Jackett, Prowlarr, Torznab or Newznab address and its API key. It joins the sources above and follows your order. Both stay sealed and are never shown again.</small>
      </div>
      <span className="custom-addon-row">
        <select value={type} onChange={(event) => setType(event.target.value)} aria-label="Indexer box type">
          {INDEXER_BOX_TYPES.map((entry) => (
            <option key={entry.id} value={entry.id}>{entry.name}</option>
          ))}
        </select>
        <input
          type="url" value={url} onChange={(event) => setUrl(event.target.value)}
          placeholder="https://box.home:9117" aria-label="Indexer box address" autoComplete="off" spellCheck={false}
        />
        <input
          type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)}
          placeholder="API key" aria-label="Indexer box API key" autoComplete="off" spellCheck={false}
        />
        <button type="submit" className="setup-secondary" disabled={busy || !url.trim() || !apiKey.trim() || count >= 2}>
          {busy ? 'Checking…' : 'Add'}
        </button>
      </span>
      {error && <p className="setup-error" role="alert">{error}</p>}
      {count >= 2 && <small className="setup-hint">You can add up to 2 indexer boxes.</small>}
    </form>
  );
}
