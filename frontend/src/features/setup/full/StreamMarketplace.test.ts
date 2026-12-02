import { describe, expect, it } from 'vitest';
import { MARKETPLACE_SOURCES, displayRows, moveId, offSources, sourceLookup } from './StreamMarketplace';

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

  it('the Off list keeps all unselected sources when the On filter is active', () => {
    const selected = ['yts', 'custom-1', 'piratebay'];
    const off = offSources(selected, 'enabled', '');
    expect(off.length).toBe(MARKETPLACE_SOURCES.length - 2);
    expect(off.some((source) => source.id === 'yts')).toBe(false);
  });

  it('the Off list still respects kind filters and search', () => {
    const off = offSources([], 'usenet', 'strict');
    expect(off.map((source) => source.id)).toEqual(['easynewspp']);
  });
});
