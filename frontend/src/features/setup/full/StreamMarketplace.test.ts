import { describe, expect, it } from 'vitest';
import { MARKETPLACE_SOURCES, displayRows, moveId, offSources, sourceLookup, toggleSelection } from './StreamMarketplace';

const boxes = [{ id: 'indexer-1', name: 'My Jackett' }];
const custom = [{ id: 'custom-1', name: 'My addon' }];
const lookup = sourceLookup(boxes, custom);

describe('Streams ordering', () => {
  it('shows every selected id, including indexer boxes and own addons, in the saved order', () => {
    const rows = displayRows(['yts', 'custom-1', 'piratebay'], lookup);
    expect(rows.map((row) => row.name)).toEqual(['YTS', 'My addon', 'The Pirate Bay']);
  });

  it('moving a visible also moves the hidden rows it actually swaps with', () => {
    const selected = ['yts', 'custom-1', 'piratebay'];
    const next = moveId(selected, 'yts', 1);
    expect(next).toEqual(['custom-1', 'yts', 'piratebay']);
    expect(displayRows(next, lookup).map((row) => row.name)).toEqual(['My addon', 'YTS', 'The Pirate Bay']);
  });

  it('the All filter keeps every unselected source', () => {
    const selected = ['yts', 'custom-1', 'piratebay'];
    const off = offSources(selected, 'all', '');
    expect(off.length).toBe(MARKETPLACE_SOURCES.length - 2);
    expect(off.some((source) => source.id === 'yts')).toBe(false);
  });

  it('kind chips filter the available sources', () => {
    const native = offSources([], 'native', '');
    expect(native.every((source) => source.kind === 'native')).toBe(true);
    const community = offSources([], 'community', '');
    expect(community.every((source) => source.kind === 'community')).toBe(true);
  });

  it('the Off list still respects kind filters and search', () => {
    const off = offSources([], 'usenet', 'strict');
    expect(off.map((source) => source.id)).toEqual(['easynewspp']);
  });

  it('a Usenet source without a login becomes pending instead of being enabled', () => {
    const easynews = MARKETPLACE_SOURCES.find((source) => source.id === 'easynewspp');
    const blocked = toggleSelection([], 'easynewspp', easynews, false);
    expect(blocked.selected).toEqual([]);
    expect(blocked.pending).toBe('easynewspp');
    const allowed = toggleSelection([], 'easynewspp', easynews, true);
    expect(allowed.selected).toEqual(['easynewspp']);
    expect(allowed.pending).toBeNull();
    expect(toggleSelection(['easynewspp'], 'easynewspp', easynews, true).selected).toEqual([]);
  });
});
