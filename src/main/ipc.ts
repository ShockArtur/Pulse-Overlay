import { app, BrowserWindow, ipcMain } from 'electron'
import type { IpcMainInvokeEvent } from 'electron'
import { existsSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { CORNERS, WEB_SERVICES, WIDGET_SECTIONS, ZODIAC_SIGNS } from '../shared/types'
import type {
  Corner,
  MediaAction,
  WebServiceId,
  WidgetSection,
  WindowBounds,
  ZodiacSign
} from '../shared/types'
import { HOTKEY } from '../shared/defaults'
import { fetchHoroscope } from './horoscope'
import { computeTimerUntil, getDndStatus, syncDndWatchers } from './dnd'
import { getNotificationCapabilities } from './integrations'
import { discoverNewsFeed, fetchNews } from './news'
import { focusMediaSource, getMediaState, runMediaAction, seekMedia, setMediaVolume } from './media'
import type { SettingsStore } from './settings'
import { normalizeFeedList } from './settings'
import { fetchTraffic, parseTrafficLocation, searchTrafficCities } from './traffic'
import {
  checkForUpdates,
  dismissLastUpdateStatus,
  downloadAndInstallUpdate,
  getLastUpdateStatus,
  getUpdateProgress,
  openUpdateLog,
  setUpdateProgressListener
} from './updater'
import {
  fetchWeather,
  parseWeatherLocation,
  searchWeatherCities
} from './weather'
import {
  applyWindowSettings,
  broadcastToOverlayWindows,
  getDetachedWindow,
  getOverlayWindowBounds,
  getSectionForWindow,
  hideMainWindow,
  isDetachedManualHeight,
  openExternalSafely,
  openSettingsInMainWindow,
  resetWindowPosition,
  resizeWindowToContent,
  resolveTheme,
  setOverlayWindowBounds,
  setWindowHover,
  setWindowPreviewOpacity,
  setWindowPreviewUiScale,
  syncDetachedWindows
} from './window'
import {
  broadcastSystemNotificationsUpdate,
  clearSystemNotifications,
  configureSystemNotifications,
  getSystemNotificationsSnapshot,
  openWindowsNotificationSettings,
  startSystemNotifications,
  stopSystemNotifications
} from './systemNotifications'
import {
  clearWebSessionMessages,
  getWebSessionStates,
  logoutWebSession,
  openWebSession,
  registerWebSessionNotifications
} from './webSessions'

function resolveLoginLaunchTarget(): { path: string; args: string[] } {
  const exeDir = dirname(process.execPath)
  const parentLauncher =
    basename(exeDir).toLowerCase() === 'app'
      ? join(dirname(exeDir), 'Pulse Overlay Launcher.exe')
      : join(exeDir, 'Pulse Overlay Launcher.exe')
  if (app.isPackaged && existsSync(parentLauncher)) {
    return { path: parentLauncher, args: [] }
  }
  return {
    path: process.execPath,
    args: ['--no-sandbox', '--disable-gpu']
  }
}

function assertTrustedSender(event: IpcMainInvokeEvent): void {
  const url = event.senderFrame?.url ?? ''
  const trusted =
    url.startsWith('file://') ||
    (!app.isPackaged && /^http:\/\/(localhost|127\.0\.0\.1):\d+\//.test(url))
  if (!trusted) throw new Error('IPC-запрос отклонён: недоверенный источник')
}

type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown

export function registerIpcHandlers(store: SettingsStore): void {
  registerWebSessionNotifications()
  configureSystemNotifications(() => store.get())
  setUpdateProgressListener((progress) => {
    broadcastToOverlayWindows('app:update-progress', progress)
  })

  const handle = (channel: string, handler: Handler): void => {
    ipcMain.handle(channel, async (event, ...args) => {
      assertTrustedSender(event)
      return handler(event, ...args)
    })
  }

  handle('settings:get', () => store.get())

  handle('settings:save', async (_event, rawPatch) => {
    const before = store.get()
    const cornerChanged =
      Boolean(rawPatch && typeof rawPatch === 'object' && 'corner' in rawPatch) &&
      (rawPatch as { corner?: unknown }).corner !== before.corner
    const patch = cornerChanged
      ? { ...(rawPatch as Record<string, unknown>), windowPosition: null }
      : rawPatch
    const next = await store.save(patch)
    applyWindowSettings(next, before.corner !== next.corner)
    syncDetachedWindows(next)
    syncDndWatchers(next.dnd)
    broadcastToOverlayWindows('settings:updated', next)

    if (next.messengerSource === 'web' && before.messengerSource !== 'web') {
      for (const id of next.enabledWebSessions) {
        void openWebSession(id, { background: true }).catch((error: unknown) => {
          console.warn(`[web:${id}] open after source switch failed:`, error)
        })
      }
    }

    if (next.messengerSource === 'system') {
      if (before.messengerSource !== 'system') {
        void startSystemNotifications().catch((error: unknown) => {
          console.warn('[system-notifications] start after source switch failed:', error)
        })
      } else if (
        before.systemNotificationFilter !== next.systemNotificationFilter ||
        JSON.stringify(before.hiddenMessengers) !== JSON.stringify(next.hiddenMessengers)
      ) {
        broadcastSystemNotificationsUpdate()
      }
    } else if (before.messengerSource === 'system') {
      stopSystemNotifications()
    }

    return next
  })

  handle('settings:reset', async () => {
    const next = await store.reset()
    applyWindowSettings(next, true)
    syncDetachedWindows(next)
    syncDndWatchers(next.dnd)
    if (next.messengerSource !== 'system') {
      stopSystemNotifications()
    }
    broadcastToOverlayWindows('settings:updated', next)
    return next
  })

  handle('news:fetch', async (_event, rawFeeds, rawLimit, rawPriorities) => {
    const current = store.get()
    const feeds = normalizeFeedList(rawFeeds, current.rssFeeds)
    const limit = typeof rawLimit === 'number' && Number.isFinite(rawLimit) ? rawLimit : current.newsLimit
    const priorities =
      rawPriorities && typeof rawPriorities === 'object' && !Array.isArray(rawPriorities)
        ? (rawPriorities as Record<string, import('../shared/types').NewsPriority>)
        : (current.newsFeedPriorities ?? {})
    return fetchNews(feeds, limit, priorities)
  })

  handle('news:discover', async (_event, rawInput) => {
    if (typeof rawInput !== 'string' || rawInput.trim().length < 2 || rawInput.length > 500) {
      throw new Error('Введите адрес сайта, RSS или @канал')
    }
    return discoverNewsFeed(rawInput)
  })

  handle('horoscope:fetch', async (_event, rawSign) => {
    if (typeof rawSign !== 'string' || !ZODIAC_SIGNS.includes(rawSign as ZodiacSign)) {
      throw new Error('Некорректный знак зодиака')
    }
    return fetchHoroscope(rawSign as ZodiacSign)
  })

  handle('weather:get', async (_event, rawLocation) => {
    const location = parseWeatherLocation(rawLocation)
    if (!location) throw new Error('Некорректный город для прогноза погоды')
    return fetchWeather(location)
  })

  handle('weather:search', async (_event, rawQuery) => {
    if (typeof rawQuery !== 'string' || rawQuery.trim().length < 2 || rawQuery.length > 80) {
      throw new Error('Введите минимум 2 символа названия города')
    }
    return searchWeatherCities(rawQuery)
  })

  handle('traffic:get', async (_event, rawLocation) => {
    const location = parseTrafficLocation(rawLocation)
    if (!location) throw new Error('Некорректный населённый пункт для пробок')
    return fetchTraffic(location)
  })

  handle('traffic:search', async (_event, rawQuery) => {
    if (typeof rawQuery !== 'string' || rawQuery.trim().length < 2 || rawQuery.length > 80) {
      throw new Error('Введите минимум 2 символа названия населённого пункта')
    }
    return searchTrafficCities(rawQuery)
  })

  handle('dnd:status', () => getDndStatus())

  handle('dnd:set-manual', async (_event, rawEnabled) => {
    if (typeof rawEnabled !== 'boolean') throw new Error('Некорректное состояние «Не беспокоить»')
    const current = store.get()
    const next = await store.save({
      dnd: {
        ...current.dnd,
        enabled: rawEnabled,
        ...(rawEnabled ? {} : { until: null })
      }
    })
    broadcastToOverlayWindows('settings:updated', next)
    syncDndWatchers(next.dnd)
    return getDndStatus()
  })

  handle('dnd:start-timer', async (_event, rawPreset) => {
    if (rawPreset !== '1h' && rawPreset !== 'morning') {
      throw new Error('Некорректный таймер «Не беспокоить»')
    }
    const current = store.get()
    const until = computeTimerUntil(rawPreset)
    const next = await store.save({
      dnd: {
        ...current.dnd,
        until
      }
    })
    broadcastToOverlayWindows('settings:updated', next)
    syncDndWatchers(next.dnd)
    return getDndStatus()
  })

  handle('dnd:clear-timer', async () => {
    const current = store.get()
    const next = await store.save({
      dnd: {
        ...current.dnd,
        until: null
      }
    })
    broadcastToOverlayWindows('settings:updated', next)
    syncDndWatchers(next.dnd)
    return getDndStatus()
  })

  handle('integrations:capabilities', () => getNotificationCapabilities(false))

  handle('integrations:request-system-access', () => getNotificationCapabilities(true))

  handle('integrations:open-system-settings', () => openWindowsNotificationSettings())

  handle('system-notifications:start', () => startSystemNotifications())

  handle('system-notifications:stop', () => {
    if (store.get().messengerSource !== 'system') {
      stopSystemNotifications()
    }
  })

  handle('system-notifications:list', () => getSystemNotificationsSnapshot())

  handle('system-notifications:clear', (_event, rawService) => {
    if (rawService !== undefined && rawService !== null) {
      if (typeof rawService !== 'string' || !WEB_SERVICES.includes(rawService as WebServiceId)) {
        throw new Error('Неизвестный мессенджер')
      }
      clearSystemNotifications(rawService as WebServiceId)
      return
    }
    clearSystemNotifications()
  })

  handle('web-sessions:list', () => getWebSessionStates())

  handle('web-sessions:open', async (_event, rawService) => {
    if (typeof rawService !== 'string' || !WEB_SERVICES.includes(rawService as WebServiceId)) {
      throw new Error('Неизвестный мессенджер')
    }
    const id = rawService as WebServiceId
    await openWebSession(id)
    if (!store.get().enabledWebSessions.includes(id)) {
      const next = await store.save({
        enabledWebSessions: [...store.get().enabledWebSessions, id]
      })
      broadcastToOverlayWindows('settings:updated', next)
    }
  })

  handle('web-sessions:clear', (_event, rawService) => {
    if (typeof rawService !== 'string' || !WEB_SERVICES.includes(rawService as WebServiceId)) {
      throw new Error('Неизвестный мессенджер')
    }
    clearWebSessionMessages(rawService as WebServiceId)
  })

  handle('web-sessions:logout', async (_event, rawService) => {
    if (typeof rawService !== 'string' || !WEB_SERVICES.includes(rawService as WebServiceId)) {
      throw new Error('Неизвестный мессенджер')
    }
    const id = rawService as WebServiceId
    await logoutWebSession(id)
    const next = await store.save({
      enabledWebSessions: store.get().enabledWebSessions.filter((value) => value !== id)
    })
    broadcastToOverlayWindows('settings:updated', next)
  })

  handle('media:get-state', () => getMediaState())

  handle('media:command', (_event, rawAction) => {
    const valid: readonly MediaAction[] = ['playPause', 'next', 'previous', 'toggleMute']
    if (typeof rawAction !== 'string' || !valid.includes(rawAction as MediaAction)) {
      throw new Error('Неизвестная медиа-команда')
    }
    return runMediaAction(rawAction as MediaAction)
  })

  handle('media:set-volume', (_event, rawVolume) => {
    if (typeof rawVolume !== 'number' || !Number.isFinite(rawVolume)) {
      throw new Error('Некорректный уровень громкости')
    }
    return setMediaVolume(rawVolume)
  })

  handle('media:seek', (_event, rawPositionSec) => {
    if (typeof rawPositionSec !== 'number' || !Number.isFinite(rawPositionSec)) {
      throw new Error('Некорректная позиция перемотки')
    }
    return seekMedia(rawPositionSec)
  })

  handle('media:focus-source', () => {
    focusMediaSource()
  })

  handle('window:hide', () => {
    hideMainWindow()
  })

  handle('window:reset-position', async (_event, rawCorner) => {
    if (typeof rawCorner !== 'string' || !CORNERS.includes(rawCorner as Corner)) {
      throw new Error('Некорректное положение окна')
    }
    const corner = rawCorner as Corner
    resetWindowPosition(corner)
    const next = await store.save({ corner, windowPosition: null })
    broadcastToOverlayWindows('settings:updated', next)
  })

  handle('window:set-content-height', (event, rawHeight, rawForce) => {
    if (typeof rawHeight !== 'number' || !Number.isFinite(rawHeight)) {
      throw new Error('Некорректная высота окна')
    }
    const senderWin = BrowserWindow.fromWebContents(event.sender)
    resizeWindowToContent(rawHeight, senderWin, Boolean(rawForce))
  })

  handle('window:get-bounds', (event) => {
    const senderWin = BrowserWindow.fromWebContents(event.sender)
    return getOverlayWindowBounds(senderWin)
  })

  const boundsSaveTimers = new Map<string, ReturnType<typeof setTimeout>>()

  handle('window:set-bounds', async (event, rawBounds, rawOptions) => {
    if (!rawBounds || typeof rawBounds !== 'object') {
      throw new Error('Некорректные границы окна')
    }
    const candidate = rawBounds as Record<string, unknown>
    if (
      typeof candidate.x !== 'number' ||
      typeof candidate.y !== 'number' ||
      typeof candidate.width !== 'number' ||
      typeof candidate.height !== 'number' ||
      !Number.isFinite(candidate.x) ||
      !Number.isFinite(candidate.y) ||
      !Number.isFinite(candidate.width) ||
      !Number.isFinite(candidate.height)
    ) {
      throw new Error('Некорректные координаты или размеры окна')
    }

    const opts =
      rawOptions && typeof rawOptions === 'object'
        ? (rawOptions as { commit?: unknown; manualHeight?: unknown })
        : {}
    const commit = Boolean(opts.commit)
    const manualHeight = Boolean(opts.manualHeight)
    const senderWin = BrowserWindow.fromWebContents(event.sender)
    const section = getSectionForWindow(senderWin)
    const clamped = setOverlayWindowBounds(
      senderWin,
      {
        x: candidate.x,
        y: candidate.y,
        width: candidate.width,
        height: candidate.height
      },
      { manualHeight }
    )

    const persistBounds = async (bounds: WindowBounds): Promise<void> => {
      const current = store.get()
      if (section === null) {
        const next = await store.save({
          windowPosition: { x: bounds.x, y: bounds.y },
          windowWidth: bounds.width,
          ...(manualHeight ? { windowHeight: bounds.height } : {})
        })
        broadcastToOverlayWindows('settings:updated', next)
      } else {
        const prev = current.detachedWindows?.[section]
        const next = await store.save({
          detachedWindows: {
            ...(current.detachedWindows ?? {}),
            [section]: {
              detached: prev?.detached ?? true,
              bounds,
              manualHeight: manualHeight || Boolean(prev?.manualHeight)
            }
          }
        })
        broadcastToOverlayWindows('settings:updated', next)
      }
    }

    const key = section ?? 'main'
    const pending = boundsSaveTimers.get(key)
    if (pending) {
      clearTimeout(pending)
      boundsSaveTimers.delete(key)
    }

    if (commit) {
      await persistBounds(clamped)
    } else {
      boundsSaveTimers.set(
        key,
        setTimeout(() => {
          boundsSaveTimers.delete(key)
          void persistBounds(clamped).catch((err) => {
            console.warn('[window] persist bounds failed:', err)
          })
        }, 400)
      )
    }

    return clamped
  })

  handle('window:set-size', async (_event, rawWidth, rawHeight) => {
    if (typeof rawWidth !== 'number' || !Number.isFinite(rawWidth)) {
      throw new Error('Некорректная ширина окна')
    }
    if (rawHeight !== null && (typeof rawHeight !== 'number' || !Number.isFinite(rawHeight))) {
      throw new Error('Некорректная высота окна')
    }
    const next = await store.save({
      windowWidth: rawWidth,
      windowHeight: rawHeight
    })
    applyWindowSettings(next, false)
    broadcastToOverlayWindows('settings:updated', next)
    return next
  })

  handle('window:detach-section', async (_event, rawSection) => {
    if (typeof rawSection !== 'string' || !WIDGET_SECTIONS.includes(rawSection as WidgetSection)) {
      throw new Error('Некорректный блок виджета')
    }
    const section = rawSection as WidgetSection
    const current = store.get()
    const prev = current.detachedWindows?.[section]
    const next = await store.save({
      windowHeight: null,
      hiddenSections: (current.hiddenSections ?? []).filter((value) => value !== section),
      detachedWindows: {
        ...(current.detachedWindows ?? {}),
        [section]: {
          detached: true,
          bounds: prev?.bounds ?? null,
          manualHeight: prev?.manualHeight ?? false
        }
      }
    })
    syncDetachedWindows(next)
    broadcastToOverlayWindows('settings:updated', next)
    return next
  })

  handle('window:attach-section', async (_event, rawSection) => {
    if (typeof rawSection !== 'string' || !WIDGET_SECTIONS.includes(rawSection as WidgetSection)) {
      throw new Error('Некорректный блок виджета')
    }
    const section = rawSection as WidgetSection
    const current = store.get()
    const prev = current.detachedWindows?.[section]
    const liveWin = getDetachedWindow(section)
    const latestBounds = liveWin ? liveWin.getBounds() : (prev?.bounds ?? null)
    const manualHeight = isDetachedManualHeight(section) || Boolean(prev?.manualHeight)
    const next = await store.save({
      windowHeight: null,
      detachedWindows: {
        ...(current.detachedWindows ?? {}),
        [section]: {
          detached: false,
          bounds: latestBounds,
          manualHeight
        }
      }
    })
    syncDetachedWindows(next)
    broadcastToOverlayWindows('settings:updated', next)
    return next
  })

  handle('window:open-settings', () => {
    openSettingsInMainWindow()
  })

  handle('window:set-hover-opacity', (event, rawHovered) => {
    if (typeof rawHovered !== 'boolean') throw new Error('Некорректное состояние hover')
    const senderWin = BrowserWindow.fromWebContents(event.sender)
    setWindowHover(rawHovered, senderWin)
  })

  handle('window:preview-opacity', (_event, rawOpacity) => {
    if (rawOpacity !== null && (typeof rawOpacity !== 'number' || !Number.isFinite(rawOpacity))) {
      throw new Error('Некорректная прозрачность предпросмотра')
    }
    setWindowPreviewOpacity(rawOpacity)
  })

  handle('window:preview-ui-scale', (_event, rawScale) => {
    if (rawScale !== null && (typeof rawScale !== 'number' || !Number.isFinite(rawScale))) {
      throw new Error('Некорректный масштаб предпросмотра')
    }
    setWindowPreviewUiScale(rawScale)
  })

  handle('app:open-external', async (_event, rawUrl) => {
    if (typeof rawUrl !== 'string') throw new Error('Некорректная ссылка')
    await openExternalSafely(rawUrl)
  })

  handle('app:quit', () => {
    app.quit()
  })

  handle('app:get-info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    hotkey: HOTKEY,
    userDataPath: app.getPath('userData')
  }))

  handle('app:get-auto-launch', () => {
    if (process.platform !== 'win32' && process.platform !== 'darwin') return false
    const target = resolveLoginLaunchTarget()
    return app.getLoginItemSettings({ path: target.path, args: target.args }).openAtLogin
  })

  handle('app:get-resolved-theme', () => resolveTheme(store.get().themeMode ?? 'system'))

  handle('app:set-auto-launch', (_event, rawEnabled) => {
    if (typeof rawEnabled !== 'boolean') throw new Error('Некорректное значение автозапуска')
    if (process.platform !== 'win32' && process.platform !== 'darwin') return false
    const target = resolveLoginLaunchTarget()
    app.setLoginItemSettings({
      openAtLogin: rawEnabled,
      path: target.path,
      args: target.args
    })
    return app.getLoginItemSettings({ path: target.path, args: target.args }).openAtLogin
  })

  handle('app:check-updates', () => checkForUpdates())

  handle('app:install-update', async (_event, rawUrl) => {
    if (typeof rawUrl !== 'string') throw new Error('Некорректная ссылка на обновление')
    await downloadAndInstallUpdate(rawUrl)
  })

  handle('app:get-update-progress', () => getUpdateProgress())

  handle('app:get-last-update-status', () => getLastUpdateStatus())

  handle('app:dismiss-last-update-status', () => dismissLastUpdateStatus())

  handle('app:open-update-log', () => openUpdateLog())
}
