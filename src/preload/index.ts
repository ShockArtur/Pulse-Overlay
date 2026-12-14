import { contextBridge, ipcRenderer, webFrame } from 'electron'
import type { WidgetApi } from '../shared/types'

ipcRenderer.on('window:zoom-changed', (_event, zoom: unknown) => {
  if (typeof zoom === 'number' && Number.isFinite(zoom) && zoom > 0) {
    webFrame.setZoomFactor(zoom)
  }
})

const api: WidgetApi = {
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    save: (patch) => ipcRenderer.invoke('settings:save', patch),
    reset: () => ipcRenderer.invoke('settings:reset'),
    onChange: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, next: Parameters<typeof callback>[0]) =>
        callback(next)
      ipcRenderer.on('settings:updated', listener)
      return () => ipcRenderer.removeListener('settings:updated', listener)
    }
  },
  news: {
    fetch: (feeds, limit, priorities) => ipcRenderer.invoke('news:fetch', feeds, limit, priorities),
    discover: (input) => ipcRenderer.invoke('news:discover', input)
  },
  horoscope: {
    fetch: (sign) => ipcRenderer.invoke('horoscope:fetch', sign)
  },
  weather: {
    get: (location) => ipcRenderer.invoke('weather:get', location),
    searchCities: (query) => ipcRenderer.invoke('weather:search', query)
  },
  traffic: {
    get: (location) => ipcRenderer.invoke('traffic:get', location),
    searchCities: (query) => ipcRenderer.invoke('traffic:search', query)
  },
  dnd: {
    getStatus: () => ipcRenderer.invoke('dnd:status'),
    setManual: (enabled) => ipcRenderer.invoke('dnd:set-manual', enabled),
    startTimer: (preset) => ipcRenderer.invoke('dnd:start-timer', preset),
    clearTimer: () => ipcRenderer.invoke('dnd:clear-timer'),
    onUpdate: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, status: Parameters<typeof callback>[0]) =>
        callback(status)
      ipcRenderer.on('dnd:update', listener)
      return () => ipcRenderer.removeListener('dnd:update', listener)
    }
  },
  window: {
    hide: () => ipcRenderer.invoke('window:hide'),
    resetPosition: (corner) => ipcRenderer.invoke('window:reset-position', corner),
    setContentHeight: (height, force) =>
      ipcRenderer.invoke('window:set-content-height', height, force),
    getBounds: () => ipcRenderer.invoke('window:get-bounds'),
    setBounds: (bounds, options) => ipcRenderer.invoke('window:set-bounds', bounds, options),
    setSize: (width, height) => ipcRenderer.invoke('window:set-size', width, height),
    detachSection: (section) => ipcRenderer.invoke('window:detach-section', section),
    attachSection: (section) => ipcRenderer.invoke('window:attach-section', section),
    openSettings: () => ipcRenderer.invoke('window:open-settings'),
    setHoverOpacity: (hovered) => ipcRenderer.invoke('window:set-hover-opacity', hovered),
    previewOpacity: (opacity) => ipcRenderer.invoke('window:preview-opacity', opacity),
    previewUiScale: (scale) => ipcRenderer.invoke('window:preview-ui-scale', scale)
  },
  integrations: {
    getNotificationCapabilities: () => ipcRenderer.invoke('integrations:capabilities'),
    requestSystemNotificationAccess: () =>
      ipcRenderer.invoke('integrations:request-system-access'),
    openSystemNotificationSettings: () =>
      ipcRenderer.invoke('integrations:open-system-settings')
  },
  systemNotifications: {
    start: () => ipcRenderer.invoke('system-notifications:start'),
    stop: () => ipcRenderer.invoke('system-notifications:stop'),
    list: () => ipcRenderer.invoke('system-notifications:list'),
    clear: (service) => ipcRenderer.invoke('system-notifications:clear', service),
    onUpdate: (callback) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        snapshot: Parameters<typeof callback>[0]
      ) => callback(snapshot)
      ipcRenderer.on('system-notifications:update', listener)
      return () => ipcRenderer.removeListener('system-notifications:update', listener)
    }
  },
  webSessions: {
    list: () => ipcRenderer.invoke('web-sessions:list'),
    open: (service) => ipcRenderer.invoke('web-sessions:open', service),
    clear: (service) => ipcRenderer.invoke('web-sessions:clear', service),
    logout: (service) => ipcRenderer.invoke('web-sessions:logout', service),
    onUpdate: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, sessions: Parameters<typeof callback>[0]) =>
        callback(sessions)
      ipcRenderer.on('web-sessions:update', listener)
      return () => ipcRenderer.removeListener('web-sessions:update', listener)
    }
  },
  media: {
    getState: () => ipcRenderer.invoke('media:get-state'),
    command: (action) => ipcRenderer.invoke('media:command', action),
    setVolume: (volume) => ipcRenderer.invoke('media:set-volume', volume),
    seek: (positionSec) => ipcRenderer.invoke('media:seek', positionSec),
    focusSource: () => ipcRenderer.invoke('media:focus-source'),
    onUpdate: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, state: Parameters<typeof callback>[0]) =>
        callback(state)
      ipcRenderer.on('media:update', listener)
      return () => ipcRenderer.removeListener('media:update', listener)
    }
  },
  app: {
    getInfo: () => ipcRenderer.invoke('app:get-info'),
    getAutoLaunch: () => ipcRenderer.invoke('app:get-auto-launch'),
    setAutoLaunch: (enabled) => ipcRenderer.invoke('app:set-auto-launch', enabled),
    getResolvedTheme: () => ipcRenderer.invoke('app:get-resolved-theme'),
    checkUpdates: () => ipcRenderer.invoke('app:check-updates'),
    installUpdate: (downloadUrl) => ipcRenderer.invoke('app:install-update', downloadUrl),
    getUpdateProgress: () => ipcRenderer.invoke('app:get-update-progress'),
    onUpdateProgress: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, progress: Parameters<typeof callback>[0]) =>
        callback(progress)
      ipcRenderer.on('app:update-progress', listener)
      return () => ipcRenderer.removeListener('app:update-progress', listener)
    },
    getLastUpdateStatus: () => ipcRenderer.invoke('app:get-last-update-status'),
    dismissLastUpdateStatus: () => ipcRenderer.invoke('app:dismiss-last-update-status'),
    openUpdateLog: () => ipcRenderer.invoke('app:open-update-log'),
    openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
    quit: () => ipcRenderer.invoke('app:quit')
  },
  events: {
    onOpenSettings: (callback) => {
      const listener = (): void => callback()
      ipcRenderer.on('ui:open-settings', listener)
      return () => ipcRenderer.removeListener('ui:open-settings', listener)
    },
    onThemeChanged: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, theme: Parameters<typeof callback>[0]) =>
        callback(theme)
      ipcRenderer.on('theme:changed', listener)
      return () => ipcRenderer.removeListener('theme:changed', listener)
    }
  }
}

contextBridge.exposeInMainWorld('widgetApi', api)
