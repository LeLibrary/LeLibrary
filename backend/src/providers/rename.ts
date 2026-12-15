'use strict';
// Renaming one library item in the provider's cloud. Only providers whose
// API exposes a rename endpoint are offered; the owner sees an explicit
// notice that this sends a provider request using the API key saved on the
// setup. Keys, item names and provider responses are never logged or echoed.
//
// TorBox: PUT /torrents/edittorrent | /usenet/editusenetdownload | /webdl/editwebdownload
// Premiumize: POST /item/rename (file) | /folder/rename (folder id)

export type RenameProviderId = 'torbox' | 'premiumize';

const RENAME_PROVIDER_LABELS: Record<RenameProviderId, string> = {
  torbox: 'TorBox',
  premiumize: 'Premiumize',
};

function supportFor(provider: unknown): { provider: RenameProviderId; label: string } | null {
  const id = String(provider || '').toLowerCase();
  if (id === 'torbox' || id === 'premiumize') return { provider: id, label: RENAME_PROVIDER_LABELS[id] };
  return null;
}

function supportedProviders(): string[] {
  return Object.keys(RENAME_PROVIDER_LABELS);
}

function providerError(provider: RenameProviderId, status: number | undefined): { error: string; status: number } {
  const label = RENAME_PROVIDER_LABELS[provider];
  if (status === 401 || status === 403) return { error: `${label} did not accept the saved API key.`, status: 401 };
  if (status === 429) return { error: `${label} is rate limiting requests. Try again shortly.`, status: 429 };
  return { error: `${label} could not rename this item. Try again shortly.`, status: 502 };
}

// Validate the name before any provider call. TorBox accepts names between
// 1 and 200 characters; keep a small margin and reject path separators.
function validateRenameName(provider: unknown, row: { name?: unknown; source_id?: unknown }, value: unknown): { ok: true; name: string } | { ok: false; error: string } {
  const support = supportFor(provider);
  if (!support) return { ok: false, error: 'This provider does not support renaming from LeLibrary.' };
  const raw = typeof value === 'string' ? value : '';
  const name = raw.trim();
  if (name.length < 2) return { ok: false, error: 'Enter a name of at least 2 characters.' };
  if (name.length > 190) return { ok: false, error: 'Keep the name under 190 characters.' };
  if (/[\u0000-\u001f\u007f]/.test(name)) return { ok: false, error: 'The name contains characters that are not allowed.' };
  if (/[\\/]/.test(name)) return { ok: false, error: 'The name cannot contain a slash or backslash.' };
  if (String(row?.name || '').trim() === name) return { ok: false, error: 'That is already the name.' };
  if (support.provider === 'premiumize' && /^f:/.test(String(row?.source_id || ''))) {
    const current = String(row?.name || '');
    const ext = /\.[A-Za-z0-9]{2,5}$/.exec(current)?.[0] || '';
    if (ext && !name.toLowerCase().endsWith(ext.toLowerCase())) {
      return { ok: false, error: `Keep the file extension (${ext}) so the file still plays.` };
    }
  }
  return { ok: true, name };
}

interface RenameRow { name?: unknown; source_id?: unknown; provider?: unknown; raw?: Record<string, unknown> | null }

async function renameProviderItem({ provider, config, row, name }: {
  provider: unknown; config: Record<string, unknown>; row: RenameRow; name: string;
}): Promise<{ ok: true; name?: string } | { ok: false; status: number; error: string }> {
  const support = supportFor(provider);
  if (!support) return { ok: false, status: 409, error: 'This provider does not support renaming from LeLibrary.' };
  if (support.provider === 'torbox') {
    const apiKey = String(config['torboxApiKey'] || '');
    const raw = row.raw && typeof row.raw === 'object' ? row.raw : {};
    const family = String(raw['source'] || '').toLowerCase() || (String(row.source_id || '').split(':')[0] === 'usenet' ? 'usenet' : String(row.source_id || '').split(':')[0] === 'webdl' ? 'webdl' : 'torrent');
    const id = Number(raw['id'] ?? String(row.source_id || '').split(':').pop());
    if (!apiKey || apiKey.length < 10) return { ok: false, status: 401, error: 'TorBox did not accept the saved API key.' };
    if (!Number.isInteger(id) || id <= 0) return { ok: false, status: 400, error: 'TorBox could not identify this item.' };
    const torbox = require('./torbox.ts') as { editTorBoxItem: (key: string, fam: string, itemId: number, newName: string) => Promise<{ ok?: boolean; error?: string; status?: number }> };
    const result = await torbox.editTorBoxItem(apiKey, family, id, name);
    if (!result.ok) return { ok: false, ...providerError('torbox', result.status) };
    return { ok: true };
  }
  const apiKey = String(config['pmApiKey'] || '');
  if (!apiKey) return { ok: false, status: 401, error: 'Premiumize did not accept the saved API key.' };
  const premiumize = require('./premiumize.ts') as { renamePremiumizeItem: (key: string, itemId: string, newName: string) => Promise<{ ok?: boolean; error?: string; status?: number; name?: string }> };
  const result = await premiumize.renamePremiumizeItem(apiKey, String(row.source_id || ''), name);
  if (!result.ok) {
    if (result.status === 400) return { ok: false, status: 400, error: 'This Premiumize item cannot be renamed from here.' };
    return { ok: false, ...providerError('premiumize', result.status) };
  }
  return result.name ? { ok: true, name: result.name } : { ok: true };
}

export interface RenameApi {
  RENAME_PROVIDER_LABELS: typeof RENAME_PROVIDER_LABELS;
  supportFor: typeof supportFor;
  supportedProviders: typeof supportedProviders;
  validateRenameName: typeof validateRenameName;
  renameProviderItem: typeof renameProviderItem;
}

module.exports = { RENAME_PROVIDER_LABELS, supportFor, supportedProviders, validateRenameName, renameProviderItem } satisfies RenameApi;
