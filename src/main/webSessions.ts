import { app, BrowserWindow, ipcMain, session, shell } from 'electron'
import { join } from 'node:path'
import type { WebMessage, WebServiceId, WebSessionState } from '../shared/types'
import { WEB_SERVICES } from '../shared/types'
import { WEB_SERVICE_META } from '../shared/defaults'
import {
  clearWebHistory,
  getWebHistory,
  HISTORY_LIMIT_PER_SERVICE,
  pushWebMessage
} from './messageHistory'
import { broadcastToOverlayWindows, resourcePath } from './window'

interface SessionRuntime {
  window: BrowserWindow
  allowClose: boolean
  unread: number
  messages: WebMessage[]
  lastNotificationAt: string | null
  lastNotificationKey: string
  lastNotificationTime: number
  seenDomKeys: Set<string>
}

const runtimes = new Map<WebServiceId, SessionRuntime>()
let notificationCounter = 0
let notificationHandlerRegistered = false
let disposed = false

function isWebService(value: unknown): value is WebServiceId {
  return typeof value === 'string' && (WEB_SERVICES as readonly string[]).includes(value)
}

function getRuntimeBySender(sender: Electron.WebContents): [WebServiceId, SessionRuntime] | null {
  for (const [id, runtime] of runtimes) {
    if (runtime.window.webContents === sender) return [id, runtime]
  }
  return null
}

function cloneMessages(messages: WebMessage[]): WebMessage[] {
  return messages.map((message) => ({ ...message }))
}

export function getWebSessionStates(): WebSessionState[] {
  return WEB_SERVICES.map((id) => {
    const meta = WEB_SERVICE_META[id]
    const runtime = runtimes.get(id)
    const messages = runtime ? runtime.messages : getWebHistory(id)
    return {
      id,
      name: meta.name,
      url: meta.url,
      opened: Boolean(runtime),
      unread: runtime?.unread ?? 0,
      messages: cloneMessages(messages),
      lastNotificationAt: runtime?.lastNotificationAt ?? messages[0]?.receivedAt ?? null
    }
  })
}

function sendUpdate(): void {
  broadcastToOverlayWindows('web-sessions:update', getWebSessionStates())
}

export function parseUnreadFromTitle(title: string): number {
  const clean = title.trim()
  if (!clean) return 0

  const patterns = [
    /\((\d+)\+?\)/,
    /\[(\d+)\+?\]/,
    /(\d+)\s+(?:нов(?:ое|ых|ые)\s+сообщен|сообщен|unread|new\s+message)/i,
    /^\s*(\d{1,3})\+?\s*[·•|—-]/
  ]

  for (const pattern of patterns) {
    const match = clean.match(pattern)
    if (!match) continue
    const value = Number(match[1])
    if (Number.isFinite(value)) return Math.min(99, Math.max(0, value))
  }

  return 0
}

export function applyUnreadCountToState(
  state: {
    unread: number
  },
  unread: number
): boolean {
  const clamped = Math.min(99, Math.max(0, Math.round(unread)))
  if (clamped === state.unread) return false
  state.unread = clamped
  return true
}

function applyUnreadCount(
  _id: WebServiceId,
  runtime: SessionRuntime,
  unread: number
): void {
  if (applyUnreadCountToState(runtime, unread)) {
    sendUpdate()
  }
}

function truncate(value: unknown, max: number): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''
}

const GENERIC_UNREAD_BODY_RE =
  /^(?:новое сообщение|новых сообщений:\s*\d+|you have \d+ new messages?|\d+ new messages?)$/i
const NOISE_MESSAGE_RE =
  /^(?:непрочитанные|есть непрочитанные сообщения\s*:?\s*\d*)$/i
const NOISE_FRAGMENT_RE = /(?:подключение\.\.\.|сов из хогвартса пока нет)/i

export function normalizeIncomingWebNotification(
  serviceName: string,
  rawTitle: unknown,
  rawBody: unknown
): { title: string; body: string } | null {
  const title = truncate(rawTitle, 240)
  const body = truncate(rawBody, 1200)
  if (!title && !body) return null
  if (NOISE_MESSAGE_RE.test(title) || NOISE_FRAGMENT_RE.test(title) || NOISE_FRAGMENT_RE.test(body)) {
    return null
  }
  const resolvedTitle = title || serviceName
  const resolvedBody = body || resolvedTitle
  if (
    resolvedTitle.toLowerCase() === serviceName.toLowerCase() &&
    GENERIC_UNREAD_BODY_RE.test(resolvedBody)
  ) {
    return null
  }
  return { title: resolvedTitle, body: resolvedBody }
}

export function applyDomSyncToState(
  id: WebServiceId,
  serviceName: string,
  state: {
    unread: number
    messages: WebMessage[]
    lastNotificationAt: string | null
    lastNotificationKey: string
    lastNotificationTime: number
    seenDomKeys: Set<string>
  },
  rawPayload: unknown,
  now = Date.now(),
  onPushMessage?: (msg: WebMessage) => void
): boolean {
  if (!rawPayload || typeof rawPayload !== 'object') return false
  const payload = rawPayload as { unread?: unknown; items?: unknown }
  const domUnread =
    typeof payload.unread === 'number' && Number.isFinite(payload.unread)
      ? Math.min(99, Math.max(0, Math.round(payload.unread)))
      : 0
  const rawItems = Array.isArray(payload.items) ? payload.items.slice(0, 6) : []
  let changed = false

  for (let i = rawItems.length - 1; i >= 0; i--) {
    const rawItem = rawItems[i]
    if (!rawItem || typeof rawItem !== 'object') continue
    const item = rawItem as Record<string, unknown>
    const domKey = truncate(item.key, 300)
    const normalized = normalizeIncomingWebNotification(serviceName, item.title, item.body)
    if (!domKey || !normalized) continue
    if (state.seenDomKeys.has(domKey)) continue
    state.seenDomKeys.add(domKey)
    if (state.seenDomKeys.size > 200) {
      const oldest = state.seenDomKeys.values().next().value
      if (oldest !== undefined) state.seenDomKeys.delete(oldest)
    }

    const msgKey = `${normalized.title}\u0000${normalized.body}`
    const duplicateRecent =
      msgKey === state.lastNotificationKey && now - state.lastNotificationTime < 5_000
    if (duplicateRecent) continue

    const alreadyRecent = state.messages
      .slice(0, 8)
      .some(
        (existing) =>
          existing.title === normalized.title && existing.body === normalized.body
      )
    if (alreadyRecent) continue

    const recentNotifMatchesBody =
      now - state.lastNotificationTime < 5_000 &&
      state.messages[0] &&
      (normalized.body.endsWith(state.messages[0].body) ||
        state.messages[0].body.endsWith(normalized.body))
    if (recentNotifMatchesBody) continue

    const message: WebMessage = {
      id: `${id}-dom-${now}-${++notificationCounter}`,
      title: normalized.title,
      body: normalized.body,
      receivedAt: new Date(now).toISOString()
    }
    state.lastNotificationKey = msgKey
    state.lastNotificationTime = now
    state.lastNotificationAt = message.receivedAt
    state.messages = [message, ...state.messages].slice(0, HISTORY_LIMIT_PER_SERVICE)
    onPushMessage?.(message)
    changed = true
  }

  if (domUnread !== state.unread) {
    if (changed) {
      state.unread = domUnread
    } else if (domUnread > 0 || now - state.lastNotificationTime > 4_000) {
      if (applyUnreadCountToState(state, domUnread)) {
        changed = true
      }
    }
  }

  return changed
}

function configureSession(id: WebServiceId): Electron.Session {
  const meta = WEB_SERVICE_META[id]
  const ses = session.fromPartition(meta.partition)

  ses.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(permission === 'notifications')
  })
  ses.setPermissionCheckHandler((_webContents, permission) => permission === 'notifications')
  ses.setUserAgent(
    `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`
  )

  return ses
}

function showRuntimeWindow(runtime: SessionRuntime): void {
  if (runtime.window.isDestroyed()) return
  runtime.window.setSkipTaskbar(false)
  runtime.window.show()
  runtime.window.focus()
}

export async function openWebSession(
  id: WebServiceId,
  options: { background?: boolean } = {}
): Promise<void> {
  if (!isWebService(id)) throw new Error('Неизвестный мессенджер')
  const background = options.background === true
  const existing = runtimes.get(id)
  if (existing) {
    if (!background) {
      showRuntimeWindow(existing)
    }
    return
  }

  const meta = WEB_SERVICE_META[id]
  configureSession(id)

  const window = new BrowserWindow({
    width: 1120,
    height: 840,
    minWidth: 820,
    minHeight: 600,
    show: false,
    skipTaskbar: background,
    title: `Pulse · ${meta.name}`,
    backgroundColor: '#0b111e',
    autoHideMenuBar: true,
    ...(resourcePath('icon.png') ? { icon: resourcePath('icon.png') } : {}),
    webPreferences: {
      partition: meta.partition,
      preload: join(__dirname, '../preload/webSession.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
      backgroundThrottling: false
    }
  })

  const cachedMessages = getWebHistory(id)
  const runtime: SessionRuntime = {
    window,
    allowClose: false,
    unread: 0,
    messages: cachedMessages,
    lastNotificationAt: cachedMessages[0]?.receivedAt ?? null,
    lastNotificationKey: '',
    lastNotificationTime: 0,
    seenDomKeys: new Set()
  }
  runtimes.set(id, runtime)

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (!window.isVisible()) {
      return { action: 'deny' }
    }
    if (url === '' || url === 'about:blank' || url.startsWith('https://')) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          autoHideMenuBar: true
        }
      }
    }
    void shell.openExternal(url).catch(() => undefined)
    return { action: 'deny' }
  })

  window.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return
    if (input.key === 'F5' || ((input.control || input.meta) && input.key.toLowerCase() === 'r')) {
      event.preventDefault()
      window.webContents.reloadIgnoringCache()
    }
  })

  const syncUnreadFromTitle = (title?: string): void => {
    const resolvedTitle = title ?? window.webContents.getTitle()
    applyUnreadCount(id, runtime, parseUnreadFromTitle(resolvedTitle))
  }

  window.webContents.on('page-title-updated', (_event, title) => {
    syncUnreadFromTitle(title)
  })

  window.webContents.on('did-navigate-in-page', () => {
    syncUnreadFromTitle()
  })

  window.webContents.on('did-finish-load', () => {
    reloadAttempts = 0
    clearUnresponsiveTimer()
    if (process.platform === 'win32' || process.platform === 'darwin') {
      try {
        app.setBadgeCount(0)
      } catch {
        // Ignore badge reset error.
      }
    }
    void flushSession(window.webContents.session)
    syncUnreadFromTitle()
    if (background) return
    if (window.isVisible()) return
    window.show()
    sendUpdate()
  })

  window.on('focus', () => {
    syncUnreadFromTitle()
  })

  window.on('blur', () => {
    syncUnreadFromTitle()
    void flushSession(window.webContents.session)
  })

  window.on('ready-to-show', () => {
    if (!background && !window.isVisible()) window.show()
  })

  let reloadAttempts = 0
  let unresponsiveTimer: ReturnType<typeof setTimeout> | null = null

  const clearUnresponsiveTimer = (): void => {
    if (unresponsiveTimer) {
      clearTimeout(unresponsiveTimer)
      unresponsiveTimer = null
    }
  }

  const softReload = (reason: string): void => {
    if (disposed || runtime.allowClose || window.isDestroyed()) return
    if (reloadAttempts >= 3) return
    reloadAttempts += 1
    console.warn(`[web:${id}] soft reload (${reason}), attempt ${reloadAttempts}`)
    setTimeout(() => {
      if (!disposed && !runtime.allowClose && !window.isDestroyed()) {
        window.webContents.reload()
      }
    }, 800)
  }
  window.on('close', (event) => {
    if (runtime.allowClose) return
    event.preventDefault()
    // Hide the web client so it keeps running in the background without
    // cluttering the taskbar; it can be reopened from the widget anytime.
    syncUnreadFromTitle()
    void flushSession(window.webContents.session)
    window.setSkipTaskbar(true)
    window.hide()
  })

  window.on('minimize', () => {
    void flushSession(window.webContents.session)
  })

  window.on('closed', () => {
    clearUnresponsiveTimer()
    if (runtimes.get(id) === runtime) runtimes.delete(id)
    sendUpdate()
  })

  window.webContents.on('render-process-gone', (_event, details) => {
    console.error(`[web:${id}] renderer process gone:`, details.reason, details.exitCode)
    clearUnresponsiveTimer()
    if (details.reason !== 'clean-exit') {
      softReload(`render-process-gone:${details.reason}`)
    }
  })

  window.on('unresponsive', () => {
    console.warn(`[web:${id}] window unresponsive`)
    clearUnresponsiveTimer()
    unresponsiveTimer = setTimeout(() => {
      unresponsiveTimer = null
      softReload('unresponsive')
    }, 6000)
  })

  window.on('responsive', () => {
    clearUnresponsiveTimer()
  })

  window.webContents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
    console.warn(`[web:${id}] load failed ${code} ${description} ${url}`)
    if (isMainFrame && code !== -3 && !disposed && !runtime.allowClose) {
      softReload(`did-fail-load:${code}`)
    }
  })

  void window.loadURL(meta.url).catch((error) => {
    console.warn(`[web:${id}] loadURL failed:`, error)
    if (!background && !window.isDestroyed()) {
      window.setSkipTaskbar(false)
      window.show()
    }
  })

  // Some login pages never fire ready-to-show; still give the user a window.
  if (!background) {
    setTimeout(() => {
      if (!window.isDestroyed() && !window.isVisible()) {
        window.setSkipTaskbar(false)
        window.show()
      }
    }, 2500)
  }

  sendUpdate()
}

export async function logoutWebSession(id: WebServiceId): Promise<void> {
  if (!isWebService(id)) throw new Error('Неизвестный мессенджер')
  const runtime = runtimes.get(id)
  if (runtime) {
    runtime.allowClose = true
    runtime.window.destroy()
    runtimes.delete(id)
  }

  const meta = WEB_SERVICE_META[id]
  const ses = session.fromPartition(meta.partition)
  await ses.clearStorageData()
  await ses.clearCache()
  sendUpdate()
}

export function clearWebSessionMessages(id: WebServiceId): void {
  if (!isWebService(id)) throw new Error('Неизвестный мессенджер')
  clearWebHistory(id)
  const runtime = runtimes.get(id)
  if (runtime) {
    runtime.unread = 0
    runtime.messages = []
    runtime.lastNotificationAt = null
    runtime.lastNotificationKey = ''
    runtime.seenDomKeys.clear()
  }
  sendUpdate()
}

async function flushSession(ses: Electron.Session): Promise<void> {
  try {
    await Promise.allSettled([ses.cookies.flushStore(), ses.flushStorageData()])
  } catch {
    // A closed/crashed session must not block app shutdown.
  }
}

/** Persist cookies, localStorage and IndexedDB for active sessions before exit. */
export async function flushWebSessions(): Promise<void> {
  if (runtimes.size === 0) return
  const flushes = Array.from(runtimes.values())
    .filter((runtime) => !runtime.window.isDestroyed())
    .map((runtime) => flushSession(runtime.window.webContents.session))
  await Promise.race([
    Promise.allSettled(flushes),
    new Promise<void>((resolve) => setTimeout(resolve, 3500))
  ])
}

export function disposeWebSessions(): void {
  disposed = true
  for (const runtime of runtimes.values()) {
    runtime.allowClose = true
    if (!runtime.window.isDestroyed()) runtime.window.destroy()
  }
  runtimes.clear()
}

export function registerWebSessionNotifications(): void {
  if (notificationHandlerRegistered) return
  notificationHandlerRegistered = true

  ipcMain.on('web-session:notification', (event, rawPayload) => {
    if (disposed) return
    const entry = getRuntimeBySender(event.sender)
    if (!entry) return
    const [id, runtime] = entry
    if (!rawPayload || typeof rawPayload !== 'object') return

    const payload = rawPayload as Record<string, unknown>
    const meta = WEB_SERVICE_META[id]
    const normalized = normalizeIncomingWebNotification(meta.name, payload.title, payload.body)
    if (!normalized) return

    const now = Date.now()
    const key = `${normalized.title}\u0000${normalized.body}`
    if (key === runtime.lastNotificationKey && now - runtime.lastNotificationTime < 2500) return

    const message: WebMessage = {
      id: `${id}-${now}-${++notificationCounter}`,
      title: normalized.title,
      body: normalized.body,
      receivedAt: new Date(now).toISOString()
    }

    runtime.lastNotificationKey = key
    runtime.lastNotificationTime = now
    runtime.lastNotificationAt = message.receivedAt
    runtime.unread = Math.min(99, runtime.unread + 1)
    runtime.messages = [message, ...runtime.messages].slice(0, HISTORY_LIMIT_PER_SERVICE)
    pushWebMessage(id, message)
    sendUpdate()
  })

  ipcMain.on('web-session:badge', (event, rawCount) => {
    if (disposed) return
    const entry = getRuntimeBySender(event.sender)
    if (!entry) return
    const [id, runtime] = entry
    const count =
      typeof rawCount === 'number' && Number.isFinite(rawCount) ? Math.max(0, rawCount) : 0
    applyUnreadCount(id, runtime, count)
  })

  ipcMain.on('web-session:dom-sync', (event, rawPayload) => {
    if (disposed) return
    const entry = getRuntimeBySender(event.sender)
    if (!entry) return
    const [id, runtime] = entry
    const meta = WEB_SERVICE_META[id]
    const changed = applyDomSyncToState(id, meta.name, runtime, rawPayload, Date.now(), (msg) => {
      pushWebMessage(id, msg)
    })
    if (changed) {
      sendUpdate()
    }
  })
}
