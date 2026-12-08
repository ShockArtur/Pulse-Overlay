import { app, BrowserWindow, screen, shell } from 'electron'
import type { Display, Rectangle } from 'electron'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { WINDOW_HEIGHT, WINDOW_WIDTH } from '../shared/defaults'
import type { Corner, Settings } from '../shared/types'

const EDGE_MARGIN = 16
const MIN_CONTENT_HEIGHT = 200
const WINDOW_CORNER_RADIUS = 24

function applyRoundedShape(win: BrowserWindow, radius = WINDOW_CORNER_RADIUS): void {
  if (win.isDestroyed()) return
  const { width, height } = win.getBounds()
  if (width <= radius * 2 || height <= radius * 2) return

  const rects: Rectangle[] = []
  for (let y = 0; y < radius; y += 1) {
    const dy = radius - y - 0.5
    const inset = Math.max(0, Math.ceil(radius - Math.sqrt(radius * radius - dy * dy)))
    rects.push({ x: inset, y, width: Math.max(1, width - inset * 2), height: 1 })
  }

  rects.push({ x: 0, y: radius, width, height: height - radius * 2 })

  for (let i = 0; i < radius; i += 1) {
    const y = height - radius + i
    const dy = i + 0.5
    const inset = Math.max(0, Math.ceil(radius - Math.sqrt(radius * radius - dy * dy)))
    rects.push({ x: inset, y, width: Math.max(1, width - inset * 2), height: 1 })
  }

  try {
    win.setShape(rects)
  } catch (error) {
    console.warn('[window] setShape не поддерживается платформой:', error)
  }
}

let mainWindow: BrowserWindow | null = null
let quitting = false
let currentOpacity = 1
let previewOpacity: number | null = null
let currentCorner: Corner = 'top-right'
let hovered = false

export function getMainWindow(): BrowserWindow | null {
  return mainWindow
}

export function setQuitting(value: boolean): void {
  quitting = value
}

export function resourcePath(fileName: string): string {
  const base = app.isPackaged ? process.resourcesPath : join(__dirname, '../../resources')
  return join(base, fileName)
}

function computeBounds(corner: Corner, workArea: Rectangle): Rectangle {
  const width = Math.min(WINDOW_WIDTH, Math.max(320, workArea.width - EDGE_MARGIN * 2))
  const height = Math.min(WINDOW_HEIGHT, Math.max(320, workArea.height - EDGE_MARGIN * 2))
  const left = workArea.x + EDGE_MARGIN
  const right = workArea.x + workArea.width - width - EDGE_MARGIN
  const top = workArea.y + EDGE_MARGIN
  const bottom = workArea.y + workArea.height - height - EDGE_MARGIN

  return {
    x: corner.endsWith('left') ? left : right,
    y: corner.startsWith('top') ? top : bottom,
    width,
    height
  }
}

function intersects(a: Rectangle, b: Rectangle): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  )
}

function hasVisibleArea(bounds: Rectangle): boolean {
  return screen.getAllDisplays().some((display) => intersects(bounds, display.workArea))
}

function cursorDisplay(): Display {
  return screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
}

function positionWindow(corner: Corner): void {
  if (!mainWindow) return
  const display = cursorDisplay()
  mainWindow.setBounds(computeBounds(corner, display.workArea))
}

export function resetWindowPosition(corner: Corner): void {
  positionWindow(corner)
}

export function resizeWindowToContent(contentHeight: number): void {
  if (!mainWindow || !Number.isFinite(contentHeight)) return
  const current = mainWindow.getBounds()
  const display = screen.getDisplayMatching(current)
  const maxHeight = Math.min(WINDOW_HEIGHT, display.workArea.height - EDGE_MARGIN * 2)
  const target = Math.round(
    Math.min(maxHeight, Math.max(MIN_CONTENT_HEIGHT, contentHeight))
  )
  if (Math.abs(current.height - target) < 2) return

  const bottomAnchored =
    current.y + current.height >= display.workArea.y + display.workArea.height - 4
  mainWindow.setBounds({
    x: current.x,
    y: bottomAnchored ? current.y + current.height - target : current.y,
    width: current.width,
    height: target
  })
  applyRoundedShape(mainWindow)
}

export function showMainWindow(): void {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  const display = cursorDisplay()
  if (!intersects(mainWindow.getBounds(), display.workArea)) {
    mainWindow.setBounds(computeBounds(currentCorner, display.workArea))
    applyRoundedShape(mainWindow)
  }
  mainWindow.show()
  mainWindow.focus()
  mainWindow.moveTop()
}

export function toggleMainWindow(): void {
  if (!mainWindow) return
  if (mainWindow.isVisible()) {
    const display = cursorDisplay()
    if (!intersects(mainWindow.getBounds(), display.workArea)) {
      // The widget is visible on another monitor. The first hotkey press
      // should bring it to the current screen instead of hiding it.
      mainWindow.setBounds(computeBounds(currentCorner, display.workArea))
      applyRoundedShape(mainWindow)
      showMainWindow()
      return
    }
    mainWindow.hide()
  } else {
    showMainWindow()
  }
}

function syncWindowOpacity(): void {
  if (!mainWindow) return
  const target = previewOpacity ?? (hovered ? 1 : currentOpacity)
  try {
    mainWindow.setOpacity(target)
  } catch (error) {
    console.warn('[window] setOpacity не поддерживается платформой:', error)
  }
}

export function setWindowHover(hoveredValue: boolean): void {
  hovered = hoveredValue
  syncWindowOpacity()
}

export function setWindowPreviewOpacity(opacity: number | null): void {
  previewOpacity =
    typeof opacity === 'number' && Number.isFinite(opacity)
      ? Math.min(1, Math.max(0.55, opacity))
      : null
  syncWindowOpacity()
}

export function applyWindowSettings(settings: Settings, reposition = false): void {
  if (!mainWindow) return
  currentOpacity = settings.opacity
  currentCorner = settings.corner
  syncWindowOpacity()

  if (settings.alwaysOnTop) {
    mainWindow.setAlwaysOnTop(true, 'screen-saver')
  } else {
    mainWindow.setAlwaysOnTop(false)
  }

  if (reposition) positionWindow(settings.corner)
}

const sourceWindows = new Set<BrowserWindow>()

function openSourceWindow(url: URL): void {
  const target = url.toString()
  for (const existing of sourceWindows) {
    if (!existing.isDestroyed() && existing.webContents.getURL() === target) {
      existing.show()
      existing.focus()
      return
    }
  }

  const source = new BrowserWindow({
    width: 1080,
    height: 820,
    minWidth: 760,
    minHeight: 520,
    show: false,
    title: 'Pulse — источник',
    backgroundColor: '#ffffff',
    autoHideMenuBar: true,
    ...(existsSync(resourcePath('icon.png')) ? { icon: resourcePath('icon.png') } : {}),
    webPreferences: {
      partition: 'persist:pulse-links',
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false
    }
  })

  sourceWindows.add(source)
  source.setMenuBarVisibility(false)
  source.once('ready-to-show', () => source.show())
  source.webContents.once('did-finish-load', () => {
    if (!source.isDestroyed() && !source.isVisible()) source.show()
  })
  setTimeout(() => {
    if (!source.isDestroyed() && !source.isVisible()) source.show()
  }, 2500)

  source.webContents.setWindowOpenHandler(({ url: popupUrl }) => {
    void shell.openExternal(popupUrl).catch(() => undefined)
    return { action: 'deny' }
  })

  source.on('closed', () => sourceWindows.delete(source))
  void source.loadURL(target).catch((error) => console.warn('[source] load failed:', error))
}

export async function openExternalSafely(rawUrl: string): Promise<void> {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    throw new Error('Некорректная ссылка')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('Разрешены только http(s)-ссылки')
  }
  // In restricted Windows/VDI sessions shell.openExternal can resolve without
  // activating a browser. A dedicated source window is reliable and keeps the
  // user inside the widget.
  openSourceWindow(url)
}

export function createMainWindow(
  settings: Settings,
  onPositionChange?: (position: { x: number; y: number }) => void
): BrowserWindow {
  const display = cursorDisplay()
  const defaultBounds = computeBounds(settings.corner, display.workArea)
  const savedBounds = settings.windowPosition
    ? { ...defaultBounds, x: settings.windowPosition.x, y: settings.windowPosition.y }
    : null
  const bounds = savedBounds && hasVisibleArea(savedBounds) ? savedBounds : defaultBounds
  const iconPath = resourcePath('icon.png')
  const preloadPath = join(__dirname, '../preload/index.js')

  const window = new BrowserWindow({
    ...bounds,
    minWidth: 320,
    minHeight: 420,
    frame: false,
    thickFrame: false,
    // This Windows session cannot composite transparent Electron windows
    // (content stays invisible while still receiving mouse events). Use a solid
    // dark window background and whole-window opacity instead; it is reliable
    // and keeps the opacity slider functional.
    transparent: false,
    backgroundColor: '#0b111e',
    show: false,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    // Keep a taskbar entry as a fallback: the tray can be hidden by Windows,
    // and without a taskbar entry there would be no way to restore/close.
    skipTaskbar: false,
    hasShadow: false,
    autoHideMenuBar: true,
    roundedCorners: false,
    title: 'Pulse Overlay',
    ...(existsSync(iconPath) ? { icon: iconPath } : {}),
    webPreferences: {
      preload: preloadPath,
      partition: 'persist:pulse-overlay',
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
      backgroundThrottling: false
    }
  })

  mainWindow = window
  currentOpacity = settings.opacity
  currentCorner = settings.corner
  hovered = false
  applyRoundedShape(window)

  window.on('resize', () => {
    applyRoundedShape(window)
  })

  window.setMenuBarVisibility(false)
  window.setAlwaysOnTop(settings.alwaysOnTop, 'screen-saver')
  window.setOpacity(settings.opacity)

  if (process.platform === 'darwin') {
    window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  }

  let revealed = false
  const reveal = (): void => {
    if (revealed || window.isDestroyed()) return
    if (!hasVisibleArea(window.getBounds())) positionWindow(settings.corner)
    revealed = true
    window.show()
  }

  window.once('ready-to-show', reveal)
  window.webContents.once('did-finish-load', () => setTimeout(reveal, 700))
  // Even if the renderer never paints (restricted compositor, CSP, etc.),
  // do not leave the process running with an invisible window.
  setTimeout(reveal, 3000)

  window.on('show', () => {
    if (!hasVisibleArea(window.getBounds())) positionWindow(settings.corner)
  })

  window.on('hide', () => {
    hovered = false
    try {
      window.setOpacity(currentOpacity)
    } catch {
      // Platform may not support opacity.
    }
  })

  let moveSaveTimer: ReturnType<typeof setTimeout> | null = null
  window.on('moved', () => {
    if (!onPositionChange || window.isDestroyed()) return
    if (moveSaveTimer) clearTimeout(moveSaveTimer)
    moveSaveTimer = setTimeout(() => {
      if (window.isDestroyed()) return
      const { x, y } = window.getBounds()
      onPositionChange({ x, y })
    }, 350)
  })

  window.on('closed', () => {
    if (moveSaveTimer) {
      clearTimeout(moveSaveTimer)
      moveSaveTimer = null
    }
    if (mainWindow === window) {
      mainWindow = null
      // Service windows may still exist; closing the widget must quit the app.
      if (!quitting) app.quit()
    }
  })

  window.webContents.setWindowOpenHandler(({ url }) => {
    void openExternalSafely(url).catch((error) => console.warn('[window] openExternal:', error))
    return { action: 'deny' }
  })

  window.webContents.on('will-navigate', (event, url) => {
    if (url === window.webContents.getURL()) return
    event.preventDefault()
    void openExternalSafely(url).catch((error) => console.warn('[window] navigation blocked:', error))
  })

  window.webContents.on('render-process-gone', (_event, details) => {
    console.error('[window] Renderer process gone:', details.reason)
  })

  const devServerUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devServerUrl) {
    void window.loadURL(devServerUrl)
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'))
  }

  // Development/QA helper used to produce a screenshot without extra tooling.
  const screenshotPath = process.env['WIDGET_SCREENSHOT']
  if (screenshotPath && !app.isPackaged) {
    window.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        void window.webContents
          .capturePage()
          .then(async (image) => {
            await mkdir(dirname(screenshotPath), { recursive: true })
            await writeFile(screenshotPath, image.toPNG())
          })
          .catch((error) => console.error('[window] screenshot failed:', error))
          .finally(() => app.quit())
      }, 6000)
    })
  }

  return window
}
