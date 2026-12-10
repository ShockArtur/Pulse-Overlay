import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  BrowserWindow: vi.fn(),
  app: {
    getPath: () => '',
  },
  session: {
    fromPartition: vi.fn(),
  },
  shell: {
    openExternal: vi.fn(),
  },
}));

import { parseUnreadFromTitle } from '../webSessions';

describe('parseUnreadFromTitle', () => {
  it('parses unread count from title prefix', () => {
    expect(parseUnreadFromTitle('(5) Telegram')).toBe(5);
    expect(parseUnreadFromTitle('(12) WhatsApp')).toBe(12);
  });

  it('returns 0 when there is no unread count', () => {
    expect(parseUnreadFromTitle('Telegram')).toBe(0);
    expect(parseUnreadFromTitle('')).toBe(0);
  });
});
