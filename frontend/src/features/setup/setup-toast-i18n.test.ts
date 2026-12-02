import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const source = fs.readFileSync(path.resolve(__dirname, 'SetupEditPage.tsx'), 'utf8');

describe('new diagnosis copy is translated', () => {
  it('wraps diagnosis toasts in setupCopy instead of passing raw English', () => {
    for (const phrase of [
      'Manifest not reachable from here.',
      'No library rows yet: add a debrid key or Easynews login.',
    ]) {
      expect(source).toContain(`setupCopy('${phrase}', '${phrase}')`);
      expect(source).not.toContain(`toast('${phrase}', 'error')`);
    }
  });
});
