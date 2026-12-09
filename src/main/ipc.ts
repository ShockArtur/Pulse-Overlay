import { app, ipcMain } from 'electron'
import type { IpcMainInvokeEvent } from 'electron'
import { existsSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { CORNERS, WEB_SERVICES, ZODIAC_SIGNS } from '../shared/types'
import type { Corner, WebServiceId, ZodiacSign } from '../shared/types'
import { HOTKEY } from '../shared/defaults'
import { fetchHoroscope } from './horoscope'
import { getNotificationCapabilities } from './integrations'
import { fetchNews } from './news'
import type { SettingsStore } from './settings'
import { normalizeFeedList } from './settings'
import { checkForUpdates, downloadAndInstallUpdate } from './updater'
import {
  fetchWeather,
  parseWeatherLocation,
  searchWeatherCities
} from './weather'
import {
  applyWindowSettings,
  getMainWindow,
  openExternalSafely,
  resetWindowPosition,
  resizeWindowToContent,
  setWindowHover,
  setWindowPreviewOpacity
} from './window'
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

    if (next.messengerSource === 'web' && before.messengerSource !== 'web') {
      for (const id of next.enabledWebSessions) {
        void openWebSession(id, { background: true }).catch((error: unknown) => {
          console.warn(`[web:${id}] open after source switch failed:`, error)
        })
      }
    }

    return next
  })

  handle('settings:reset', async () => {
    const next = await store.reset()
    applyWindowSettings(next, true)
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

  handle('integrations:capabilities', () => getNotificationCapabilities())

  handle('web-sessions:list', () => getWebSessionStates())

  handle('web-sessions:open', async (_event, rawService) => {
    if (typeof rawService !== 'string' || !WEB_SERVICES.includes(rawService as WebServiceId)) {
      throw new Error('Неизвестный мессенджер')
    }
    const id = rawService as WebServiceId
    await openWebSession(id)
    if (!store.get().enabledWebSessions.includes(id)) {
      await store.save({ enabledWebSessions: [...store.get().enabledWebSessions, id] })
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
    await store.save({
      enabledWebSessions: store.get().enabledWebSessions.filter((value) => value !== id)
    })
  })

  handle('window:hide', () => {
    getMainWindow()?.hide()
  })

  handle('window:reset-position', async (_event, rawCorner) => {
    if (typeof rawCorner !== 'string' || !CORNERS.includes(rawCorner as Corner)) {
      throw new Error('Некорректное положение окна')
    }
    const corner = rawCorner as Corner
    resetWindowPosition(corner)
    await store.save({ corner, windowPosition: null })
  })

  handle('window:set-content-height', (_event, rawHeight) => {
    if (typeof rawHeight !== 'number' || !Number.isFinite(rawHeight)) {
      throw new Error('Некорректная высота окна')
    }
    resizeWindowToContent(rawHeight)
  })

  handle('window:set-hover-opacity', (_event, rawHovered) => {
    if (typeof rawHovered !== 'boolean') throw new Error('Некорректное состояние hover')
    setWindowHover(rawHovered)
  })

  handle('window:preview-opacity', (_event, rawOpacity) => {
    if (rawOpacity !== null && (typeof rawOpacity !== 'number' || !Number.isFinite(rawOpacity))) {
      throw new Error('Некорректная прозрачность предпросмотра')
    }
    setWindowPreviewOpacity(rawOpacity)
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
}
