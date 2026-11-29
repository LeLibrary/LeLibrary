import { useCallback } from 'react';
import { apiClient } from '@/api/client';
import type { SetupKeysDraft } from '@/features/setup/shared/config-contract';

// "Your own" indexer boxes (Jackett, Prowlarr, Torznab, Newznab). The box
// address and API key are secrets: they travel and are sealed with the keys
// (indexer1url/key, indexer2url/key) and are never shown again. The config
// keeps only { id, name, type } so a box can be ordered and labelled with the
// other stream sources.
export interface IndexerBoxRef {
  id: string;
  name: string;
  type: string;
  // Only query this box when nothing above it in your order returned results.
  fallbackOnly?: boolean;
  // Drop results whose release name already came from a higher-priority source.
  hideRepeated?: boolean;
}

export const INDEXER_BOX_SLOTS = ['indexer-1', 'indexer-2'] as const;

export const INDEXER_BOX_TYPES = [
  { id: 'jackett', name: 'Jackett' },
  { id: 'prowlarr', name: 'Prowlarr' },
  { id: 'torznab', name: 'Torznab' },
  { id: 'nzbhydra', name: 'NZBHydra' },
  { id: 'newznab', name: 'Newznab' },
] as const;

export function indexerBoxSlot(id: string): 1 | 2 | null {
  const match = /^indexer-([12])$/.exec(id);
  return match ? (Number(match[1]) as 1 | 2) : null;
}

export function indexerUrlField(id: string): keyof SetupKeysDraft | null {
  const slot = indexerBoxSlot(id);
  return slot ? (`indexer${slot}url` as keyof SetupKeysDraft) : null;
}

export function indexerKeyField(id: string): keyof SetupKeysDraft | null {
  const slot = indexerBoxSlot(id);
  return slot ? (`indexer${slot}key` as keyof SetupKeysDraft) : null;
}

export function cleanIndexerBoxes(value: unknown): IndexerBoxRef[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: IndexerBoxRef[] = [];
  for (const entry of value) {
    const row = (entry ?? {}) as Record<string, unknown>;
    const id = typeof row['id'] === 'string' ? row['id'] : '';
    if (!indexerBoxSlot(id) || seen.has(id)) continue;
    seen.add(id);
    const type = typeof row['type'] === 'string' && INDEXER_BOX_TYPES.some((t) => t.id === row['type']) ? String(row['type']) : 'torznab';
    const box: IndexerBoxRef = {
      id,
      name: typeof row['name'] === 'string' && row['name'].trim() ? row['name'].trim().slice(0, 60) : 'Indexer box',
      type,
    };
    if (row['fallbackOnly'] === true) box.fallbackOnly = true;
    if (row['hideRepeated'] === true) box.hideRepeated = true;
    out.push(box);
  }
  return out;
}

async function verifyBox(type: string, url: string, apiKey: string): Promise<{ valid: boolean; name?: string; error?: string }> {
  try {
    return await apiClient.post<{ valid: boolean; name?: string; error?: string }>('/api/verify/indexer', { type, url, apiKey });
  } catch {
    return { valid: false, error: 'Could not reach that box. Check the address and try again.' };
  }
}

// Add / remove for a page. Returns an error message, or null on success.
export function useIndexerBoxActions({ custom, setCustom, setKeys, addons, setAddons, onRemoveKey }: {
  custom: IndexerBoxRef[];
  setCustom: (next: IndexerBoxRef[]) => void;
  setKeys: (update: (prev: SetupKeysDraft) => SetupKeysDraft) => void;
  addons: string[];
  setAddons: (next: string[]) => void;
  onRemoveKey?: ((field: keyof SetupKeysDraft) => void) | undefined;
}) {
  const add = useCallback(async (type: string, rawUrl: string, apiKey: string): Promise<string | null> => {
    const url = rawUrl.trim();
    const key = apiKey.trim();
    if (!INDEXER_BOX_TYPES.some((t) => t.id === type)) return 'Pick Jackett, Prowlarr, Torznab or Newznab first.';
    if (!url) return 'Paste the indexer box address.';
    if (!key) return 'Paste the indexer box API key.';
    const slot = INDEXER_BOX_SLOTS.find((id) => !custom.some((row) => row.id === id));
    if (!slot) return 'You can add up to 2 indexer boxes.';
    const result = await verifyBox(type, url, key);
    if (!result.valid) return result.error || 'Could not reach that box. Check the address and try again.';
    const urlField = indexerUrlField(slot)!;
    const keyField = indexerKeyField(slot)!;
    setKeys((prev) => ({ ...prev, [urlField]: url, [keyField]: key }));
    const label = INDEXER_BOX_TYPES.find((t) => t.id === type)?.name ?? 'Indexer box';
    setCustom([...custom, { id: slot, name: `${label} box`, type }]);
    setAddons([...addons.filter((id) => id !== slot), slot]);
    return null;
  }, [custom, setCustom, setKeys, addons, setAddons]);

  const remove = useCallback((id: string) => {
    const urlField = indexerUrlField(id);
    const keyField = indexerKeyField(id);
    if (urlField) {
      setKeys((prev) => { const next = { ...prev }; delete next[urlField]; return next; });
      onRemoveKey?.(urlField);
    }
    if (keyField) {
      setKeys((prev) => { const next = { ...prev }; delete next[keyField]; return next; });
      onRemoveKey?.(keyField);
    }
    setCustom(custom.filter((row) => row.id !== id));
    setAddons(addons.filter((kept) => kept !== id));
  }, [custom, setCustom, setKeys, addons, setAddons, onRemoveKey]);

  return { add, remove };
}
