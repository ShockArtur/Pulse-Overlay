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
import {
  applyDomSyncToState,
  applyUnreadCountToState,
  normalizeIncomingWebNotification,
  parseUnreadFromTitle,
} from '../webSessions';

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
  it('updates unread badge count without injecting placeholder messages', () => {
    const state = { unread: 0 };

    expect(applyUnreadCountToState(state, 18)).toBe(true);
    expect(state.unread).toBe(18);
    expect(applyUnreadCountToState(state, 18)).toBe(false);
    expect(applyUnreadCountToState(state, 0)).toBe(true);
    expect(state.unread).toBe(0);
  });
});

describe('normalizeIncomingWebNotification', () => {
  it('rejects generic unread placeholders and VK service noise', () => {
    expect(normalizeIncomingWebNotification('Telegram', 'Telegram', 'Новых сообщений: 18')).toBeNull();
    expect(normalizeIncomingWebNotification('ВКонтакте', 'ВКонтакте', 'Новое сообщение')).toBeNull();
    expect(normalizeIncomingWebNotification('ВКонтакте', 'Есть непрочитанные сообщения: 1', 'Виктория')).toBeNull();
    expect(normalizeIncomingWebNotification('ВКонтакте', 'Непрочитанные', 'подключение... · Поиск')).toBeNull();
  });

  it('preserves personal and group messages', () => {
    expect(normalizeIncomingWebNotification('ВКонтакте', 'Виктория Мухтарова', 'Привет!')).toEqual({
      title: 'Виктория Мухтарова',
      body: 'Привет!',
    });
    expect(normalizeIncomingWebNotification('ВКонтакте', 'Рабочий чат', 'Иван: Созвон в 16:00')).toEqual({
      title: 'Рабочий чат',
      body: 'Иван: Созвон в 16:00',
    });
  });
});

describe('applyDomSyncToState', () => {
  it('preserves newest-first order and ignores duplicates and noise', () => {
    const state: {
      unread: number;
      messages: WebMessage[];
      lastNotificationAt: string | null;
      lastNotificationKey: string;
      lastNotificationTime: number;
      seenDomKeys: Set<string>;
    } = {
      unread: 0,
      messages: [],
      lastNotificationAt: null,
      lastNotificationKey: '',
      lastNotificationTime: 0,
      seenDomKeys: new Set(),
    };

    const changed = applyDomSyncToState(
      'vk',
      'ВКонтакте',
      state,
      {
        unread: 2,
        items: [
          { key: '1', title: 'Виктория Мухтарова', body: 'Первая строка сверху' },
          { key: '2', title: 'Рабочий чат', body: 'Иван: Вторая строка' },
          { key: 'noise', title: 'Есть непрочитанные сообщения: 1', body: 'Шум' },
        ],
      },
      10_000
    );

    expect(changed).toBe(true);
    expect(state.unread).toBe(2);
    expect(state.messages.map((m) => m.title)).toEqual(['Виктория Мухтарова', 'Рабочий чат']);

    // Repeated sync with same keys produces no changes.
    expect(
      applyDomSyncToState(
        'vk',
        'ВКонтакте',
        state,
        {
          unread: 2,
          items: [
            { key: '1', title: 'Виктория Мухтарова', body: 'Первая строка сверху' },
            { key: '2', title: 'Рабочий чат', body: 'Иван: Вторая строка' },
          ],
        },
        15_000
      )
    ).toBe(false);
  });
});
