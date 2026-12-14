import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: {
    getPath: () => '',
  },
}));

import { createDefaultSettings } from '../../shared/defaults';
import { normalizeSettings } from '../settings';

describe('normalizeSettings', () => {
  it('returns valid defaults for null or corrupted input', () => {
    const base = createDefaultSettings();
    const fromNull = normalizeSettings(null, base);
    expect(fromNull.themeMode).toBe(base.themeMode);
    expect(fromNull.windowWidth).toBe(base.windowWidth);

    const fromGarbage = normalizeSettings({ windowWidth: 'bad', themeMode: 123 }, base);
    expect(fromGarbage.windowWidth).toBe(base.windowWidth);
    expect(fromGarbage.themeMode).toBe(base.themeMode);
  });

  it('preserves valid overrides', () => {
    const base = createDefaultSettings();
    const res = normalizeSettings(
      {
        themeMode: 'light',
        backdropMaterial: 'mica',
        windowWidth: 420,
      },
      base
    );
    expect(res.themeMode).toBe('light');
    expect(res.backdropMaterial).toBe('mica');
    expect(res.windowWidth).toBe(420);
  });

  it('appends new sections such as media and timer to legacy sectionOrder', () => {
    const base = createDefaultSettings();
    const res = normalizeSettings(
      {
        sectionOrder: ['messengers', 'news', 'weather', 'traffic', 'horoscope'],
      },
      base
    );
    expect(res.sectionOrder).toContain('media');
    expect(res.sectionOrder).toContain('timer');
    expect(res.sectionOrder.indexOf('messengers')).toBe(0);
  });

  it('normalizes uiScale around 1.0 baseline (0.75..1.4)', () => {
    const base = createDefaultSettings();
    expect(base.uiScale).toBe(1);
    expect(normalizeSettings({ uiScale: 0.5 }, base).uiScale).toBe(0.75);
    expect(normalizeSettings({ uiScale: 2.0 }, base).uiScale).toBe(1.4);
    expect(normalizeSettings({ uiScale: 1.13 }, base).uiScale).toBe(1.15);
  });
});
