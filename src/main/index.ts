import { app, dialog, globalShortcut, Menu } from 'electron'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync
} from 'node:fs'
import { dirname, join } from 'node:path'
import {
  HOTKEY,
  HOTKEY_ALT,
  HOTKEY_QUIT,
  HOTKEY_QUIT_ALT,
  WEB_SERVICE_META
} from '../shared/defaults'
import { WEB_SERVICES } from '../shared/types'
import type { WebServiceId } from '../shared/types'
import { registerIpcHandlers } from './ipc'
import { disposeDndManager, initDndManager } from './dnd'
import { disposeMediaController } from './media'
import { SettingsStore } from './settings'
import { createAppTray } from './tray'
import { disposeSystemNotifications, startSystemNotifications } from './systemNotifications'
import { markUpdateStartupOk } from './updater'
import { flushMessageHistory } from './messageHistory'
import { disposeWebSessions, flushWebSessions, openWebSession } from './webSessions'
import {
  broadcastToOverlayWindows,
  createMainWindow,
  getMainWindow,
  registerDetachedWindowCallbacks,
  setQuitting,
  showMainWindow,
  syncDetachedWindows,
  toggleMainWindow
} from './window'

// When ELECTRON_RUN_AS_NODE=1 is inherited (some CI/agent shells set it),
// Electron never creates a browser process and `app` is undefined. Fail with
// an actionable message instead of a cryptic stack trace.
if (!app || typeof app.setName !== 'function') {
  console.error(
    '[startup] Electron запущен в режиме Node (ELECTRON_RUN_AS_NODE). ' +
      'Удалите ELECTRON_RUN_AS_NODE из окружения или запускайте через `npm run dev` / start.cmd.'
  )
  process.exit(1)
}

app.setName('Pulse Overlay')

// Store Chromium's profile in LocalAppData so `npm run pack` / updates to
// `dist/win-unpacked` never wipe user settings or logged-in web sessions.
// Use a local `pulse-profile` only when explicitly requested via `.portable`
// marker next to the executable or `PULSE_PORTABLE=1`.
const legacyUserData = join(app.getPath('appData'), 'Pulse Overlay')
const localProfileBase =
  process.platform === 'win32' && process.env.LOCALAPPDATA
    ? join(process.env.LOCALAPPDATA, 'PulseOverlay')
    : legacyUserData
const appBaseDir = app.isPackaged ? dirname(process.execPath) : process.cwd()
const portableProfile = join(appBaseDir, 'pulse-profile')
const usePortable =
  process.env['PULSE_PORTABLE'] === '1' || existsSync(join(appBaseDir, '.portable'))

const isolatedUserData = usePortable
  ? portableProfile
  : join(localProfileBase, 'profile-v1')
const legacySettings = join(legacyUserData, 'settings.json')
const portableSettings = join(portableProfile, 'settings.json')
const isolatedSettings = join(isolatedUserData, 'settings.json')
try {
  mkdirSync(isolatedUserData, { recursive: true })
  if (!usePortable) {
    if (existsSync(portableSettings) && !existsSync(isolatedSettings)) {
      copyFileSync(portableSettings, isolatedSettings)
    } else if (existsSync(legacySettings) && !existsSync(isolatedSettings)) {
      copyFileSync(legacySettings, isolatedSettings)
    }
    const portablePartitions = join(portableProfile, 'Partitions')
    const isolatedPartitions = join(isolatedUserData, 'Partitions')
    if (existsSync(portablePartitions) && !existsSync(isolatedPartitions)) {
      cpSync(portablePartitions, isolatedPartitions, { recursive: true })
    }
  }
} catch (error) {
  console.warn('[startup] Не удалось подготовить изолированный профиль:', error)
}
app.setPath('userData', isolatedUserData)
app.setPath('crashDumps', join(isolatedUserData, 'Crashpad'))
console.log('[startup] profile:', isolatedUserData)

const hasSingleInstanceLock = app.requestSingleInstanceLock()

function detectSavedWebSessions(): WebServiceId[] {
  return WEB_SERVICES.filter((id) => {
    const partition = WEB_SERVICE_META[id].partition.replace(/^persist:/, '')
    const root = join(app.getPath('userData'), 'Partitions', partition)
    return (
      existsSync(join(root, 'Network', 'Cookies')) ||
      existsSync(join(root, 'Local Storage')) ||
      existsSync(join(root, 'IndexedDB'))
    )
  })
}

function quitApplication(): void {
  setQuitting(true)
  app.quit()
}

async function bootstrap(): Promise<void> {
  if (process.platform === 'win32') {
    app.setAppUserModelId('com.myoverlaywidget.pulse')
  }
  if (process.platform === 'darwin') app.dock?.hide()

  Menu.setApplicationMenu(null)

  const store = new SettingsStore()
  let settings = await store.load()

  registerDetachedWindowCallbacks({
    onBoundsChange: (section, bounds, manualHeight) => {
      const current = store.get()
      const prev = current.detachedWindows?.[section]
      void store
        .save({
          detachedWindows: {
            ...(current.detachedWindows ?? {}),
            [section]: {
              detached: prev?.detached ?? true,
              bounds,
              manualHeight: manualHeight || Boolean(prev?.manualHeight)
            }
          }
        })
        .then((next) => {
          broadcastToOverlayWindows('settings:updated', next)
        })
        .catch((error: unknown) => {
          console.warn(`[window:${section}] save bounds failed:`, error)
        })
    },
    onClosedByUser: (section) => {
      const current = store.get()
      const prev = current.detachedWindows?.[section]
      void store
        .save({
          detachedWindows: {
            ...(current.detachedWindows ?? {}),
            [section]: {
              detached: false,
              bounds: prev?.bounds ?? null,
              manualHeight: prev?.manualHeight ?? false
            }
          }
        })
        .then((next) => {
          broadcastToOverlayWindows('settings:updated', next)
        })
        .catch((error: unknown) => {
          console.warn(`[window:${section}] attach after close failed:`, error)
        })
    }
  })

  const window = createMainWindow(settings, (position) => {
    void store
      .save({ windowPosition: position })
      .then((next) => {
        broadcastToOverlayWindows('settings:updated', next)
      })
      .catch((error: unknown) => {
        console.warn('[window] save position failed:', error)
      })
  })

  markUpdateStartupOk()

  registerIpcHandlers(store)
  initDndManager({
    getSettings: () => store.get(),
    onTimerExpired: async () => {
      const current = store.get()
      if (!current.dnd.until) return
      const next = await store.save({
        dnd: { ...current.dnd, until: null }
      })
      broadcastToOverlayWindows('settings:updated', next)
    }
  })
  syncDetachedWindows(settings)
  createAppTray(window, store, quitApplication)

  // Migrate profiles created before enabledWebSessions existed: restore any
  // web partition that already has cookies/local storage.
  if (settings.messengerSource === 'web' && settings.enabledWebSessions.length === 0) {
    const detected = detectSavedWebSessions()
    if (detected.length > 0) {
      settings = await store.save({ enabledWebSessions: detected })
    }
  }

  if (settings.messengerSource === 'system') {
    void startSystemNotifications().catch((error: unknown) => {
      console.warn('[system-notifications] startup listener failed:', error)
    })
  }

  if (settings.messengerSource === 'web' && settings.enabledWebSessions.length > 0) {
    settings.enabledWebSessions.forEach((id, index) => {
      setTimeout(() => {
        if (getMainWindow()?.isDestroyed()) return
        void openWebSession(id, { background: true }).catch((error: unknown) => {
          console.warn(`[web:${id}] auto-restore failed:`, error)
        })
      }, 1500 * (index + 1))
    })
  }

  const registerShortcut = (accelerator: string, handler: () => void): void => {
    if (!globalShortcut.register(accelerator, handler)) {
      console.warn(`[shortcut] Не удалось зарегистрировать ${accelerator}. Возможно, комбинация занята.`)
    }
  }
  registerShortcut(HOTKEY, () => toggleMainWindow())
  registerShortcut(HOTKEY_ALT, () => toggleMainWindow())
  registerShortcut(HOTKEY_QUIT, () => quitApplication())
  registerShortcut(HOTKEY_QUIT_ALT, () => quitApplication())

  app.on('second-instance', () => showMainWindow())
  app.on('activate', () => showMainWindow())
}

if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.whenReady().then(bootstrap).catch((error: unknown) => {
    console.error('[startup] Fatal error:', error)
    dialog.showErrorBox(
      'Pulse Overlay не запустился',
      error instanceof Error ? error.message : String(error)
    )
    app.quit()
  })

  let quitFlushStarted = false
  app.on('before-quit', (event) => {
    setQuitting(true)
    if (quitFlushStarted) return
    quitFlushStarted = true
    event.preventDefault()
    void flushWebSessions()
      .catch((error: unknown) => console.warn('[web] flush before quit failed:', error))
      .finally(() => {
        flushMessageHistory()
        disposeDndManager()
        disposeMediaController()
        disposeSystemNotifications()
        disposeWebSessions()
        app.quit()
      })
  })

  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (event) => event.preventDefault())
  })
}

export { getMainWindow }
