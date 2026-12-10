import type { NotificationCapabilities } from '../../../../shared/types';

export function parseFeeds(value: string): { feeds: string[]; error: string | null } {
  const candidates = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const feeds: string[] = [];
  const invalid: string[] = [];

  for (const candidate of candidates) {
    try {
      const url = new URL(candidate);
      if ((url.protocol !== 'https:' && url.protocol !== 'http:') || candidate.length > 2048) {
        invalid.push(candidate);
      } else if (!feeds.includes(candidate)) {
        feeds.push(candidate);
      }
    } catch {
      invalid.push(candidate);
    }
  }

  if (invalid.length > 0) return { feeds, error: `Некорректный URL: ${invalid[0]}` };
  if (feeds.length === 0) return { feeds, error: 'Добавьте хотя бы одну RSS-ленту' };
  return { feeds, error: null };
}

export function integrationLabel(
  value: NotificationCapabilities['system'] | NotificationCapabilities['matrix'] | undefined
): { text: string; className: string } {
  if (!value) return { text: 'проверка…', className: 'text-slate-500' };
  if (value.available) return { text: 'готов', className: 'text-emerald-300' };
  if ('access' in value && value.access === 'denied') {
    return { text: 'запрещён в ОС', className: 'text-amber-300' };
  }
  if (value.configured) return { text: 'настроен, не подключён', className: 'text-amber-300' };
  return { text: 'не настроен', className: 'text-slate-500' };
}
