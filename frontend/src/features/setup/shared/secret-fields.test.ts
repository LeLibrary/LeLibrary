import { describe, expect, it } from 'vitest';
import { KEY_FIELDS, isSecretField } from './secret-fields';
import { buildBackup } from './setup-backup';
import { draftRequestConfig } from '@/features/setup/preview/preview-model';

describe('credential field registry', () => {
  it('strips Easynews credentials from a settings backup', () => {
    const backup = buildBackup({
      tier: 'full',
      name: 'test',
      config: { tmdbApiKey: 'synthetic-tmdb', easynewsUser: 'synthetic-user', easynewsPass: 'synthetic-pass', homeOrder: [] },
    });
    expect(backup.config).not.toHaveProperty('easynewsUser');
    expect(backup.config).not.toHaveProperty('easynewsPass');
    expect(backup.config).toHaveProperty('homeOrder');
  });

  it('keeps Easynews credentials out of draft request configs', () => {
    const draft = draftRequestConfig({ easynewsUser: 'synthetic-user', easynewsPass: 'synthetic-pass', name: 'x' });
    expect(draft).not.toHaveProperty('easynewsUser');
    expect(draft).not.toHaveProperty('easynewsPass');
    expect(draft).toHaveProperty('name');
  });

  it('registers the Easynews fields and tvdbApiKey', () => {
    for (const field of ['easynewsUser', 'easynewsPass', 'tvdbApiKey', 'stremthruAuth']) {
      expect(KEY_FIELDS).toContain(field);
      expect(isSecretField(field)).toBe(true);
    }
  });
});
