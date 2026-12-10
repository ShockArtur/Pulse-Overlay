import { describe, expect, it } from 'vitest';
import { parseTelegramChannel, parseTelegramHtml } from '../news';

describe('parseTelegramChannel', () => {
  it('extracts channel name from t.me URLs', () => {
    expect(parseTelegramChannel('https://t.me/s/durov')).toBe('durov');
    expect(parseTelegramChannel('https://t.me/rbc_news')).toBe('rbc_news');
  });

  it('returns null for regular RSS URLs', () => {
    expect(parseTelegramChannel('https://habr.com/ru/rss/all/all/')).toBeNull();
    expect(parseTelegramChannel('')).toBeNull();
  });
});

describe('parseTelegramHtml', () => {
  it('parses posts from Telegram web preview HTML', () => {
    const html = `
      <div class="tgme_widget_message_wrap">
        <div class="tgme_widget_message" data-post="durov/123">
          <div class="tgme_widget_message_text">Заголовок поста\nВторая строка текста</div>
          <a class="tgme_widget_message_date" href="https://t.me/durov/123">
            <time datetime="2026-12-10T10:00:00+00:00">10:00</time>
          </a>
        </div>
      </div>
    `;
    const items = parseTelegramHtml(html, 'durov');
    expect(items.length).toBe(1);
    expect(items[0].title).toContain('Заголовок поста');
    expect(items[0].link).toBe('https://t.me/durov/123');
    expect(items[0].source).toBe('@durov');
  });

  it('returns empty array for broken or empty HTML', () => {
    expect(parseTelegramHtml('', 'durov')).toEqual([]);
    expect(parseTelegramHtml('<div>no messages</div>', 'durov')).toEqual([]);
  });
});
