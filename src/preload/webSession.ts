import { contextBridge, ipcRenderer, webFrame } from 'electron'

contextBridge.exposeInMainWorld('__pulseNotify', {
  notify: (payload: { title?: string; body?: string; tag?: string; icon?: string }) => {
    ipcRenderer.send('web-session:notification', payload)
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
    const WrappedNotification = function (title, options) {
      forward(title, options);
      return new NativeNotification(title, options);
    };
    WrappedNotification.prototype = NativeNotification.prototype;
    WrappedNotification.requestPermission = NativeNotification.requestPermission
      ? NativeNotification.requestPermission.bind(NativeNotification)
      : undefined;
    WrappedNotification.maxActions = NativeNotification.maxActions;
    Object.defineProperty(WrappedNotification, 'permission', {
      get: () => (NativeNotification.permission === 'denied' ? 'denied' : 'granted')
    });
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      value: WrappedNotification
    });
  }

  const registration = window.ServiceWorkerRegistration;
  if (registration?.prototype?.showNotification) {
    const original = registration.prototype.showNotification;
    registration.prototype.showNotification = function (title, options) {
      forward(title, options);
      return original.apply(this, arguments);
    };
  }

  if (window.Navigator?.prototype) {
    try {
      Object.defineProperty(window.Navigator.prototype, 'setAppBadge', {
        configurable: true,
        value: () => Promise.resolve()
      });
      Object.defineProperty(window.Navigator.prototype, 'clearAppBadge', {
        configurable: true,
        value: () => Promise.resolve()
      });
    } catch (_) {}
  }
})();`

void webFrame.executeJavaScript(patch).catch((error) => {
  console.warn('[web-session] Notification patch failed:', error)
})
