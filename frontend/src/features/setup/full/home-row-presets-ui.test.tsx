import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const api = vi.hoisted(() => ({
  get: vi.fn(() => new Promise(() => {})),
  post: vi.fn(() => new Promise(() => {})), put: vi.fn(), patch: vi.fn(), delete: vi.fn(),
}));
vi.mock('@/api/client', () => ({ apiClient: api }));

const { HomeRowsSection } = await import('@/features/setup/full/HomeRowsSection');
const { HOME_ROW_PRESETS } = await import('@/features/setup/full/home-row-presets');

describe('Home preset menu', () => {
  it('renders a preset menu with a row count for each preset', () => {
    const html = renderToStaticMarkup(
      <HomeRowsSection rows={[]} onChange={() => {}} platform="nuvio" prefix="torbox" />,
    );
    expect(html).toContain('hr-preset');
    expect(html).toContain('Home presets');
    for (const preset of HOME_ROW_PRESETS) {
      expect(html).toContain(preset.label.replace(/&/g, '&amp;'));
      expect(html).toContain(preset.hint.replace(/&/g, '&amp;'));
    }
    expect(html).toContain('Add rows');
  });
});
