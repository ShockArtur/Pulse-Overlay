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

import type { WebMessage } from '../../shared/types';
import { applyUnreadCountToState, parseUnreadFromTitle } from '../webSessions';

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

describe('applyUnreadCountToState', () => {
  it('updates existing unread placeholder in-place instead of duplicating', () => {
    const state: {
      unread: number;
      messages: WebMessage[];
      lastNotificationAt: string | null;
      lastNotificationTime: number;
    } = {
      unread: 0,
      messages: [],
      lastNotificationAt: null,
      lastNotificationTime: 0,
    };

    expect(applyUnreadCountToState('telegram', 'Telegram', state, 17, 10_000)).toBe(true);
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0].body).toBe('Новых сообщений: 17');

    // Bounce 17 -> 16 -> 19 after >5s updates the top placeholder instead of adding a new card.
    expect(applyUnreadCountToState('telegram', 'Telegram', state, 16, 12_000)).toBe(true);
    expect(applyUnreadCountToState('telegram', 'Telegram', state, 19, 20_000)).toBe(true);
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0].body).toBe('Новых сообщений: 19');
  });

  it('does not add unread placeholder right after a real notification', () => {
    const state = {
      unread: 1,
      messages: [
        {
          id: 'telegram-1000-1',
          title: 'Анна',
          body: 'Привет!',
          receivedAt: '2026-12-12T08:00:00.000Z',
        },
      ],
      lastNotificationAt: '2026-12-12T08:00:00.000Z',
      lastNotificationTime: 10_000,
    };

    expect(applyUnreadCountToState('telegram', 'Telegram', state, 2, 12_000)).toBe(true);
    expect(state.unread).toBe(2);
    expect(state.messages).toHaveLength(1);
  });
});
