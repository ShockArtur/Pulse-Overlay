import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: {
    getVersion: () => '0.2.16',
    getPath: () => '',
    isPackaged: false,
  },
}));

import { isNewerVersion } from '../updater';

describe('isNewerVersion', () => {
  it('detects newer minor and patch versions', () => {
    expect(isNewerVersion('0.2.10', '0.2.9')).toBe(true);
    expect(isNewerVersion('0.3.0', '0.2.16')).toBe(true);
    expect(isNewerVersion('1.0.0', '0.9.99')).toBe(true);
  });

  it('handles v-prefix', () => {
    expect(isNewerVersion('v0.2.17', '0.2.16')).toBe(true);
    expect(isNewerVersion('v0.2.16', 'v0.2.16')).toBe(false);
  });

  it('returns false for equal or older versions', () => {
    expect(isNewerVersion('0.2.16', '0.2.16')).toBe(false);
    expect(isNewerVersion('0.2.15', '0.2.16')).toBe(false);
    expect(isNewerVersion('0.1.99', '0.2.0')).toBe(false);
  });
});
