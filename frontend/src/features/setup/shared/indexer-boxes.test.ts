import { describe, expect, it } from 'vitest';
import { cleanIndexerBoxes, indexerBoxSlot, indexerKeyField, indexerUrlField } from '@/features/setup/shared/indexer-boxes';
import { editSaveBody, snapshotFromSaved } from '@/features/setup/shared/edit-mode';

describe('your own indexer boxes', () => {
  it('maps slots to sealed key fields and nothing else', () => {
    expect(indexerBoxSlot('indexer-1')).toBe(1);
    expect(indexerBoxSlot('indexer-2')).toBe(2);
    expect(indexerBoxSlot('indexer-3')).toBeNull();
    expect(indexerBoxSlot('custom-1')).toBeNull();
    expect(indexerUrlField('indexer-1')).toBe('indexer1url');
    expect(indexerKeyField('indexer-2')).toBe('indexer2key');
    expect(indexerUrlField('torrentio')).toBeNull();
  });

  it('keeps only valid, unique slots with a known box type', () => {
    expect(cleanIndexerBoxes([
      { id: 'indexer-1', name: 'My Jackett', type: 'jackett' },
      { id: 'indexer-1', name: 'dup', type: 'jackett' },
      { id: 'bad', name: 'x', type: 'jackett' },
      { id: 'indexer-2', type: 'mystery' },
    ])).toEqual([
      { id: 'indexer-1', name: 'My Jackett', type: 'jackett' },
      { id: 'indexer-2', name: 'Indexer box', type: 'torznab' },
    ]);
  });

  it('the address and key go in keys on edit, names in config, and removal clears all three', () => {
    const saved = snapshotFromSaved({ customIndexers: [{ id: 'indexer-1', name: 'Old', type: 'prowlarr' }] }, {}, 'Home');
    const added = {
      ...saved,
      keys: { indexer2url: 'https://box.example/torznab', indexer2key: 'secret-key' },
      customIndexers: [...saved.customIndexers, { id: 'indexer-2', name: 'Torznab box', type: 'torznab' }],
    };
    const body = editSaveBody({ current: added, saved, savedName: 'Home', savedTier: 'partial', tier: 'partial', providerServices: [], clearKeys: [] });
    expect(body?.keys).toEqual({ indexer2url: 'https://box.example/torznab', indexer2key: 'secret-key' });
    expect(body?.config).toMatchObject({ customIndexers: [{ id: 'indexer-1', name: 'Old', type: 'prowlarr' }, { id: 'indexer-2', name: 'Torznab box', type: 'torznab' }] });
    expect(JSON.stringify(body?.config)).not.toContain('box.example');

    const removed = { ...saved, customIndexers: [] };
    const clear = editSaveBody({ current: removed, saved, savedName: 'Home', savedTier: 'partial', tier: 'partial', providerServices: [], clearKeys: ['indexer1url', 'indexer1key'] });
    expect(clear?.config).toMatchObject({ customIndexers: [] });
  });
});

describe('search time limit', () => {
  const base = { savedName: 'Home', savedTier: 'partial' as const, tier: 'partial' as const, providerServices: [], clearKeys: [] as string[] };
  it('saves a preset, and clearing back to Balanced drops the field', () => {
    const saved = snapshotFromSaved({}, {}, 'Home');
    const picked = { ...saved, externalTimeoutMs: 3000 };
    const body = editSaveBody({ current: picked, saved, ...base });
    expect(body?.config).toMatchObject({ externalTimeoutMs: 3000 });

    const back = { ...picked, externalTimeoutMs: undefined };
    const cleared = editSaveBody({ current: back, saved: picked, ...base });
    expect(cleared?.config ?? {}).not.toHaveProperty('externalTimeoutMs');
    expect(cleared?.clearConfig).toContain('externalTimeoutMs');
  });

  it('an untouched setup sends no timeout field', () => {
    const saved = snapshotFromSaved({}, {}, 'Home');
    const body = editSaveBody({ current: { ...saved }, saved, ...base });
    expect(body).toBeNull();
  });

  it('saves preferred groups and caps, and clearing drops them', () => {
    const saved = snapshotFromSaved({}, {}, 'Home');
    const picked = { ...saved, preferredGroups: ['FLUX', 'KITSUNE'], maxPerResolution: { '4k': 2, '1080p': 4 } };
    const body = editSaveBody({ current: picked, saved, ...base });
    expect(body?.config).toMatchObject({ preferredGroups: ['FLUX', 'KITSUNE'], maxPerResolution: { '4k': 2, '1080p': 4 } });

    const back = { ...picked, preferredGroups: [], maxPerResolution: {} };
    const cleared = editSaveBody({ current: back, saved: picked, ...base });
    expect(cleared?.config ?? {}).not.toHaveProperty('preferredGroups');
    expect(cleared?.config ?? {}).not.toHaveProperty('maxPerResolution');
    expect(cleared?.clearConfig).toContain('preferredGroups');
    expect(cleared?.clearConfig).toContain('maxPerResolution');
  });
});
