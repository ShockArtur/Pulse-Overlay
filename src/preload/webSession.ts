import { contextBridge, ipcRenderer, webFrame } from 'electron'

interface DomSyncItem {
  key: string
  title: string
  body: string
}

contextBridge.exposeInMainWorld('__pulseNotify', {
  notify: (payload: { title?: string; body?: string; tag?: string; icon?: string }) => {
    ipcRenderer.send('web-session:notification', payload)
  },
  badge: (count: number | null) => {
    ipcRenderer.send('web-session:badge', count)
  },
  domSync: (payload: { unread: number; items: DomSyncItem[] }) => {
    ipcRenderer.send('web-session:dom-sync', payload)
  }
})

const patch = `(() => {
  if (window.__pulseNotificationPatched) return;
  window.__pulseNotificationPatched = true;

  const bridge = window.__pulseNotify;
  if (!bridge) return;

  const forward = (title, options) => {
    try {
      bridge.notify({
        title: typeof title === 'string' ? title : String(title ?? ''),
        body: typeof options?.body === 'string' ? options.body : '',
        tag: typeof options?.tag === 'string' ? options.tag : '',
        icon: typeof options?.icon === 'string' ? options.icon : ''
      });
    } catch (_) {}
  };

  const NativeNotification = window.Notification;
  if (NativeNotification) {
    const resolvePermissionValue = (perm) => (perm === 'denied' ? 'denied' : 'granted');

    const WrappedNotification = function (title, options) {
      forward(title, options);
      try {
        return new NativeNotification(title, options);
      } catch (_) {
        return {
          title: typeof title === 'string' ? title : String(title ?? ''),
          body: typeof options?.body === 'string' ? options.body : '',
          onclick: null,
          onclose: null,
          onerror: null,
          onshow: null,
          close() {},
          addEventListener() {},
          removeEventListener() {},
          dispatchEvent() { return true; }
        };
      }
    };
    WrappedNotification.prototype = NativeNotification.prototype;
    WrappedNotification.requestPermission = function (callback) {
      let promise;
      try {
        promise = NativeNotification.requestPermission
          ? Promise.resolve(NativeNotification.requestPermission.call(NativeNotification)).then(
              resolvePermissionValue,
              () => 'granted'
            )
          : Promise.resolve('granted');
      } catch (_) {
        promise = Promise.resolve('granted');
      }
      if (typeof callback === 'function') {
        promise.then((result) => {
          try { callback(result); } catch (_) {}
        });
      }
      return promise;
    };
    WrappedNotification.maxActions = NativeNotification.maxActions;
    Object.defineProperty(WrappedNotification, 'permission', {
      get: () => resolvePermissionValue(NativeNotification.permission)
    });
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      value: WrappedNotification
    });
  }

  if (navigator.permissions?.query) {
    try {
      const originalQuery = navigator.permissions.query.bind(navigator.permissions);
      navigator.permissions.query = function (descriptor) {
        if (descriptor && descriptor.name === 'notifications') {
          return originalQuery(descriptor)
            .then((status) => {
              if (status && (status.state === 'granted' || status.state === 'denied')) {
                return status;
              }
              return {
                state: 'granted',
                name: 'notifications',
                onchange: null,
                addEventListener() {},
                removeEventListener() {},
                dispatchEvent() { return true; }
              };
            })
            .catch(() => ({
              state: 'granted',
              name: 'notifications',
              onchange: null,
              addEventListener() {},
              removeEventListener() {},
              dispatchEvent() { return true; }
            }));
        }
        return originalQuery(descriptor);
      };
    } catch (_) {}
  }

  const registration = window.ServiceWorkerRegistration;
  if (registration?.prototype?.showNotification) {
    const original = registration.prototype.showNotification;
    registration.prototype.showNotification = function (title, options) {
      forward(title, options);
      try {
        return Promise.resolve(original.apply(this, arguments)).catch(() => undefined);
      } catch (_) {
        return Promise.resolve(undefined);
      }
    };
  }

  if (window.Navigator?.prototype) {
    try {
      Object.defineProperty(window.Navigator.prototype, 'setAppBadge', {
        configurable: true,
        value: (contents) => {
          try {
            const count =
              typeof contents === 'number' && Number.isFinite(contents)
                ? Math.max(0, Math.round(contents))
                : 1;
            bridge.badge(count);
          } catch (_) {}
          return Promise.resolve();
        }
      });
      Object.defineProperty(window.Navigator.prototype, 'clearAppBadge', {
        configurable: true,
        value: () => {
          try {
            bridge.badge(0);
          } catch (_) {}
          return Promise.resolve();
        }
      });
    } catch (_) {}
  }

  const host = (location.hostname || '').toLowerCase();
  const isVkHost =
    host === 'vk.me' ||
    host.endsWith('.vk.me') ||
    host === 'vk.com' ||
    host.endsWith('.vk.com') ||
    host === 'vk.ru' ||
    host.endsWith('.vk.ru');

  if (isVkHost) {
    const parseCounterText = (raw) => {
      if (!raw) return 0;
      const clean = String(raw).trim();
      const plusMatch = clean.match(/^(\\d+)\\+?$/);
      if (plusMatch) return Math.min(99, Math.max(0, Number(plusMatch[1])));
      const wordMatch = clean.match(/(\\d+)\\s+(?:непрочитан|нов)/i);
      if (wordMatch) return Math.min(99, Math.max(0, Number(wordMatch[1])));
      return 0;
    };

    const isTimeLike = (text) =>
      /^(\\d{1,2}:\\d{2}|сегодня|вчера|только что|\\d+\\s*(?:м|мин|ч|д)\\.?)$/i.test(text);

    const NOISE_LINE_RE =
      /^(?:подключение\\.{0,3}|connecting\\.{0,3}|поиск|все|бизнес|непрочитанные|архив|звонки|чаты|контакты|настройки|закреплено|черновик|печатает\\.{0,3}|есть непрочитанные сообщения\\s*:?\\s*\\d*|непрочитанн(?:ое|ых)\\s+сообщени[яей]?)$/i;
    const NOISE_ROW_RE = /(?:подключение\\.\\.\\.|сов из хогвартса пока нет)/i;
    const MEDIA_LABEL_RE =
      /^(?:фото(?:графия)?|видео|стикер|голосовое сообщение|аудиозапись|файл|документ|запись на стене|история|подарок|звонок|опрос|геолокация|контакт|вы)$/i;
    const ROW_SELECTOR =
      'a[href*="/convo/"], a[href*="sel="], [data-testid*="convo" i], [class*="ConvoListItem" i], [class*="DialogItem" i], [role="listitem"]';

    const extractVkRows = () => {
      const candidates = document.querySelectorAll(ROW_SELECTOR);
      const items = [];
      const seenElements = new Set();
      let sumUnread = 0;

      for (const row of candidates) {
        if (!(row instanceof HTMLElement)) continue;
        if (row.closest('nav, header, [role="tablist"], [role="tab"]')) continue;
        if (row.querySelector(ROW_SELECTOR)) continue;
        if (seenElements.has(row)) continue;
        seenElements.add(row);

        const rowText = (row.innerText || '').trim();
        if (!rowText || NOISE_ROW_RE.test(rowText)) continue;

        const badgeEls = row.querySelectorAll(
          '.vkuiCounter__host, [class*="Counter__host"], [class*="unread" i], [class*="Unread" i], [aria-label*="непрочитан" i]'
        );
        if (badgeEls.length === 0 || badgeEls.length > 3) continue;

        let badgeEl = null;
        let badgeCount = 0;
        for (const candidateBadge of badgeEls) {
          const val =
            parseCounterText(candidateBadge.textContent) ||
            parseCounterText(candidateBadge.getAttribute('aria-label'));
          if (val > 0) {
            badgeEl = candidateBadge;
            badgeCount = val;
            break;
          }
        }
        if (!badgeEl || badgeCount <= 0) continue;

        sumUnread += badgeCount;

        const badgeText = (badgeEl.textContent || '').trim();
        let rawLines = rowText
          .split(/\\r?\\n+/)
          .map((line) => line.replace(/\\s+/g, ' ').trim())
          .filter(
            (line) =>
              line.length > 0 &&
              line !== badgeText &&
              !/^\\d+\\+?$/.test(line) &&
              !isTimeLike(line) &&
              !NOISE_LINE_RE.test(line)
          );

        if (rawLines.length === 1 && rawLines[0].includes(' · ')) {
          const dotIdx = rawLines[0].indexOf(' · ');
          const left = rawLines[0].slice(0, dotIdx).trim();
          const right = rawLines[0].slice(dotIdx + 3).trim();
          if (left && right) {
            rawLines = [left, right];
          }
        }

        if (rawLines.length < 2) continue;
        const title = rawLines[0].slice(0, 120);
        if (!title || NOISE_LINE_RE.test(title) || NOISE_ROW_RE.test(title)) continue;

        let body = '';
        if (rawLines.length >= 3) {
          const maybeAuthor = rawLines[1].replace(/:\\s*$/, '').trim();
          const restText = rawLines.slice(2).join(' · ').trim();
          if (
            maybeAuthor &&
            maybeAuthor.length <= 45 &&
            !MEDIA_LABEL_RE.test(maybeAuthor) &&
            restText
          ) {
            body = (maybeAuthor + ': ' + restText).slice(0, 300);
          } else {
            body = rawLines.slice(1).join(' · ').slice(0, 300);
          }
        } else {
          body = rawLines[1].slice(0, 300);
        }

        if (!body || NOISE_LINE_RE.test(body) || NOISE_ROW_RE.test(body)) continue;
        const href = row.getAttribute('href') || row.getAttribute('data-testid') || title;
        items.push({
          key: href + '\\u0000' + title + '\\u0000' + body,
          title,
          body
        });
        if (items.length >= 10) break;
      }

      if (sumUnread === 0) {
        const navBadges = document.querySelectorAll(
          '.vkuiTabbarItem__tabbarItemIndicatorCounter, [aria-label*="непрочитан" i], [class*="Navigation" i] .vkuiCounter__host'
        );
        for (const el of navBadges) {
          const val = parseCounterText(el.textContent) || parseCounterText(el.getAttribute('aria-label'));
          if (val > sumUnread) sumUnread = val;
        }
      }

      return { unread: Math.min(99, sumUnread), items };
    };

    let lastSig = '';
    let scanTimer = 0;

    const scanVk = () => {
      try {
        const snapshot = extractVkRows();
        const sig = JSON.stringify(snapshot);
        if (sig !== lastSig) {
          lastSig = sig;
          bridge.domSync(snapshot);
        }
      } catch (_) {}
    };

    const scheduleScan = () => {
      if (scanTimer) return;
      scanTimer = window.setTimeout(() => {
        scanTimer = 0;
        scanVk();
      }, 900);
    };

    const attachObserver = () => {
      if (!document.body) {
        window.setTimeout(attachObserver, 400);
        return;
      }
      const observer = new MutationObserver(scheduleScan);
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true
      });
      window.setInterval(scanVk, 4000);
      window.setTimeout(scanVk, 1500);
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', attachObserver, { once: true });
    } else {
      attachObserver();
    }
  }
})();`

void webFrame.executeJavaScript(patch).catch((error) => {
  console.warn('[web-session] Notification patch failed:', error)
})
