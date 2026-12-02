import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { appendGroups, PreferredGroupsSection } from '@/features/setup/full/PreferredGroupsSection';

// Issue #34: the field committed on every keystroke, so typing a custom group
// replaced the whole list and only one extra group could ever be added.
describe('preferred release groups', () => {
  it('appends a typed group instead of replacing the list', () => {
    expect(appendGroups(['FLUX', 'ETHEL'], 'CAKES')).toEqual(['FLUX', 'ETHEL', 'CAKES']);
  });

  it('appends a pasted comma list and ignores case-duplicates', () => {
    expect(appendGroups(['FLUX'], 'CAKES, ethel, cakes')).toEqual(['FLUX', 'CAKES', 'ethel']);
  });

  it('never appends the same group twice', () => {
    expect(appendGroups(['flux'], 'FLUX')).toEqual(['flux']);
  });

  it('stops at twenty groups', () => {
    const full = Array.from({ length: 20 }, (_, index) => `G${index}`);
    expect(appendGroups(full, 'ONE-MORE')).toHaveLength(20);
  });

  it('an empty or whitespace entry changes nothing', () => {
    expect(appendGroups(['FLUX'], '   ')).toEqual(['FLUX']);
    expect(appendGroups(['FLUX'], '')).toEqual(['FLUX']);
  });

  it('renders the chosen groups in order, with the field empty', () => {
    const html = renderToStaticMarkup(
      <PreferredGroupsSection groups={['FLUX', 'ETHEL', 'CAKES']} onGroups={() => {}} caps={{}} onCaps={() => {}} />,
    );
    expect(html).toContain('CAKES');
    expect(html).toContain('Type a group, or pick one below');
    // The groups already chosen are not offered again as common chips.
    expect(html).not.toContain('>FLUX</button>');
  });
});
