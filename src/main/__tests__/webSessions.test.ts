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
  it('parses unread count from parentheses and brackets', () => {
    expect(parseUnreadFromTitle('(5) Telegram')).toBe(5);
    expect(parseUnreadFromTitle('(12) WhatsApp')).toBe(12);
    expect(parseUnreadFromTitle('(99+) VK Мессенджер')).toBe(99);
    expect(parseUnreadFromTitle('[3] VK Мессенджер')).toBe(3);
  });

  it('parses unread count from Russian and English text titles', () => {
    expect(parseUnreadFromTitle('1 новое сообщение — VK')).toBe(1);
    expect(parseUnreadFromTitle('4 новых сообщения')).toBe(4);
    expect(parseUnreadFromTitle('7 unread messages')).toBe(7);
    expect(parseUnreadFromTitle('2 · VK Мессенджер')).toBe(2);
  });

  it('returns 0 when there is no unread count', () => {
    expect(parseUnreadFromTitle('Telegram')).toBe(0);
    expect(parseUnreadFromTitle('VK Мессенджер')).toBe(0);
    expect(parseUnreadFromTitle('')).toBe(0);
  });
});
