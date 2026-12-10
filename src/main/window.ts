import { app, BrowserWindow, nativeTheme, screen, shell } from 'electron'
import type { Display, Rectangle } from 'electron'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import {
  DETACHED_WINDOW_HEIGHT,
  DETACHED_WINDOW_WIDTH,
  MAX_WINDOW_HEIGHT,
  MAX_WINDOW_WIDTH,
  MIN_DETACHED_HEIGHT,
  MIN_DETACHED_WIDTH,
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  SECTION_LABELS,
  WINDOW_HEIGHT,
  WINDOW_WIDTH
} from '../shared/defaults'
import { WIDGET_SECTIONS } from '../shared/types'
import type {
  BackdropMaterial,
  Corner,
  ResolvedTheme,
  Settings,
  ThemeMode,
  WidgetSection,
  WindowBounds
} from '../shared/types'

const EDGE_MARGIN = 16
const MIN_CONTENT_HEIGHT = 160
const WINDOW_CORNER_RADIUS = 24

function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)))
}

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

export interface DetachedWindowCallbacks {
  onBoundsChange: (section: WidgetSection, bounds: WindowBounds, manualHeight: boolean) => void
  onClosedByUser: (section: WidgetSection) => void
}

let mainWindow: BrowserWindow | null = null
const detachedWindows = new Map<WidgetSection, BrowserWindow>()
const detachedManualHeights = new Map<WidgetSection, number>()
const programmaticClosing = new Set<WidgetSection>()
const windowHoverState = new WeakMap<BrowserWindow, boolean>()
const windowOpacityAnimations = new WeakMap<BrowserWindow, ReturnType<typeof setInterval>>()
const OPACITY_TRANSITION_MS = 150
const OPACITY_FRAME_MS = 16

let detachedCallbacks: DetachedWindowCallbacks | null = null
let quitting = false
let currentOpacity = 1
let currentAlwaysOnTop = true
let previewOpacity: number | null = null
let currentCorner: Corner = 'top-right'
let currentWidth = WINDOW_WIDTH
let currentFixedHeight: number | null = null
let lastAutoContentHeight = WINDOW_HEIGHT
let currentThemeMode: ThemeMode = 'system'
let currentBackdropMaterial: BackdropMaterial = 'solid'
let themeWatcherRegistered = false

export function resolveTheme(mode: ThemeMode = currentThemeMode): ResolvedTheme {
  if (mode === 'light') return 'light'
  if (mode === 'dark') return 'dark'
  return nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
}

function applyWindowAppearance(win: BrowserWindow): void {
  if (win.isDestroyed()) return
  const resolved = resolveTheme(currentThemeMode)
  const isGlass =
    process.platform === 'win32' &&
    (currentBackdropMaterial === 'mica' || currentBackdropMaterial === 'acrylic')

  try {
    if (isGlass) {
      const material: 'mica' | 'acrylic' =
        currentBackdropMaterial === 'mica' ? 'mica' : 'acrylic'
      win.setBackgroundColor('#00000000')
      win.setBackgroundMaterial(material)
    } else {
      if (process.platform === 'win32') {
        try {
          win.setBackgroundMaterial('none')
        } catch {
          // Ignore on Windows 10 or unsupported builds.
        }
      }
      win.setBackgroundColor(resolved === 'light' ? '#eef2f7' : '#0b111e')
    }
  } catch (error) {
    console.warn('[window] Не удалось применить тему/материал фона:', error)
  }
}

function ensureThemeWatcher(): void {
  if (themeWatcherRegistered) return
  themeWatcherRegistered = true
  nativeTheme.on('updated', () => {
    const resolved = resolveTheme(currentThemeMode)
    if (mainWindow && !mainWindow.isDestroyed()) applyWindowAppearance(mainWindow)
    for (const win of detachedWindows.values()) applyWindowAppearance(win)
    broadcastToOverlayWindows('theme:changed', resolved)
  })
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow
}

export function getDetachedWindow(section: WidgetSection): BrowserWindow | null {
  const win = detachedWindows.get(section)
  return win && !win.isDestroyed() ? win : null
}

export function getSectionForWindow(win: BrowserWindow | null): WidgetSection | null {
  if (!win) return null
  for (const [section, candidate] of detachedWindows) {
    if (candidate === win) return section
  }
  return null
}

export function registerDetachedWindowCallbacks(callbacks: DetachedWindowCallbacks): void {
  detachedCallbacks = callbacks
}

export function setQuitting(value: boolean): void {
  quitting = value
}

export function resourcePath(fileName: string): string {
  const base = app.isPackaged ? process.resourcesPath : join(__dirname, '../../resources')
  return join(base, fileName)
}

export function broadcastToOverlayWindows(channel: string, ...args: unknown[]): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, ...args)
  }
  for (const win of detachedWindows.values()) {
    if (!win.isDestroyed()) {
      win.webContents.send(channel, ...args)
    }
  }
}

function computeBounds(
  corner: Corner,
  workArea: Rectangle,
  requestedWidth = currentWidth,
  requestedHeight?: number | null
): Rectangle {
  const maxW = Math.max(MIN_WINDOW_WIDTH, workArea.width - EDGE_MARGIN * 2)
  const maxH = Math.max(MIN_WINDOW_HEIGHT, workArea.height - EDGE_MARGIN * 2)
  const width = clampInt(requestedWidth, MIN_WINDOW_WIDTH, Math.min(MAX_WINDOW_WIDTH, maxW))
  const baseHeight = requestedHeight ?? currentFixedHeight ?? WINDOW_HEIGHT
  const height = clampInt(baseHeight, MIN_WINDOW_HEIGHT, Math.min(MAX_WINDOW_HEIGHT, maxH))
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
  if (!mainWindow || mainWindow.isDestroyed()) return
  const display = cursorDisplay()
  const heightHint = currentFixedHeight ?? lastAutoContentHeight
  mainWindow.setBounds(computeBounds(corner, display.workArea, currentWidth, heightHint))
  applyRoundedShape(mainWindow)
}

export function resetWindowPosition(corner: Corner): void {
  positionWindow(corner)
}

export function resizeWindowToContent(
  contentHeight: number,
  targetWin?: BrowserWindow | null,
  force = false
): void {
  const win = targetWin ?? mainWindow
  if (!win || win.isDestroyed() || !Number.isFinite(contentHeight)) return

  const section = getSectionForWindow(win)
  const current = win.getBounds()
  const display = screen.getDisplayMatching(current)
  const maxScreenHeight = Math.min(MAX_WINDOW_HEIGHT, display.workArea.height - EDGE_MARGIN * 2)

  if (section === null) {
    // Main window
    const clampedAuto = clampInt(contentHeight, MIN_CONTENT_HEIGHT, maxScreenHeight)
    if (!force) {
      lastAutoContentHeight = clampedAuto
    }

    let targetHeight: number
    if (currentFixedHeight !== null) {
      if (force) {
        const needed = clampInt(contentHeight, MIN_WINDOW_HEIGHT, maxScreenHeight)
        targetHeight = Math.max(Math.min(currentFixedHeight, maxScreenHeight), needed)
      } else {
        targetHeight = clampInt(currentFixedHeight, MIN_WINDOW_HEIGHT, maxScreenHeight)
      }
    } else {
      targetHeight = force
        ? clampInt(contentHeight, MIN_CONTENT_HEIGHT, maxScreenHeight)
        : clampedAuto
    }

    if (Math.abs(current.height - targetHeight) < 2) return

    const bottomAnchored =
      current.y + current.height >= display.workArea.y + display.workArea.height - 4
    win.setBounds({
      x: current.x,
      y: bottomAnchored ? current.y + current.height - targetHeight : current.y,
      width: current.width,
      height: targetHeight
    })
    applyRoundedShape(win)
    return
  }

  // Detached section window
  const manualHeight = detachedManualHeights.get(section)
  let targetHeight: number
  if (typeof manualHeight === 'number') {
    if (force) {
      const needed = clampInt(contentHeight, MIN_DETACHED_HEIGHT, maxScreenHeight)
      targetHeight = Math.max(Math.min(manualHeight, maxScreenHeight), needed)
    } else {
      targetHeight = clampInt(manualHeight, MIN_DETACHED_HEIGHT, maxScreenHeight)
    }
  } else {
    targetHeight = clampInt(contentHeight, MIN_DETACHED_HEIGHT, maxScreenHeight)
  }

  if (Math.abs(current.height - targetHeight) < 2) return

  const bottomAnchored =
    current.y + current.height >= display.workArea.y + display.workArea.height - 4
  win.setBounds({
    x: current.x,
    y: bottomAnchored ? current.y + current.height - targetHeight : current.y,
    width: current.width,
    height: targetHeight
  })
  applyRoundedShape(win)
}

export function getOverlayWindowBounds(targetWin?: BrowserWindow | null): WindowBounds {
  const win = targetWin ?? mainWindow
  if (!win || win.isDestroyed()) {
    return { x: 0, y: 0, width: currentWidth, height: currentFixedHeight ?? WINDOW_HEIGHT }
  }
  return win.getBounds()
}

export function setOverlayWindowBounds(
  targetWin: BrowserWindow | null,
  rawBounds: WindowBounds,
  options?: { manualHeight?: boolean }
): WindowBounds {
  const win = targetWin ?? mainWindow
  if (!win || win.isDestroyed()) return rawBounds

  const section = getSectionForWindow(win)
  const minW = section ? MIN_DETACHED_WIDTH : MIN_WINDOW_WIDTH
  const minH = section ? MIN_DETACHED_HEIGHT : MIN_WINDOW_HEIGHT
  const clamped: WindowBounds = {
    x: Math.round(rawBounds.x),
    y: Math.round(rawBounds.y),
    width: clampInt(rawBounds.width, minW, MAX_WINDOW_WIDTH),
    height: clampInt(rawBounds.height, minH, MAX_WINDOW_HEIGHT)
  }

  if (section === null) {
    currentWidth = clamped.width
    if (options?.manualHeight) {
      currentFixedHeight = clamped.height
    }
  } else if (options?.manualHeight) {
    detachedManualHeights.set(section, clamped.height)
  }

  win.setBounds(clamped)
  applyRoundedShape(win)
  return clamped
}

export function isDetachedManualHeight(section: WidgetSection): boolean {
  return detachedManualHeights.has(section)
}

function showDetachedWindows(): void {
  const display = cursorDisplay()
  for (const [section, win] of detachedWindows) {
    if (win.isDestroyed()) continue
    if (win.isMinimized()) win.restore()
    if (!hasVisibleArea(win.getBounds())) {
      const next = computeInitialDetachedBounds(section, display.workArea)
      win.setBounds(next)
      applyRoundedShape(win)
    }
    win.showInactive()
    if (currentAlwaysOnTop) {
      win.setAlwaysOnTop(true, 'screen-saver')
    }
  }
}

function hideDetachedWindows(): void {
  for (const win of detachedWindows.values()) {
    if (win.isDestroyed()) continue
    windowHoverState.set(win, false)
    if (win.isVisible()) win.hide()
  }
}

export function hideMainWindow(): void {
  hideDetachedWindows()
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.hide()
  }
}

export function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  const display = cursorDisplay()
  if (!intersects(mainWindow.getBounds(), display.workArea)) {
    mainWindow.setBounds(
      computeBounds(
        currentCorner,
        display.workArea,
        currentWidth,
        currentFixedHeight ?? lastAutoContentHeight
      )
    )
    applyRoundedShape(mainWindow)
  }
  showDetachedWindows()
  mainWindow.show()
  mainWindow.focus()
  mainWindow.moveTop()
}

export function openSettingsInMainWindow(): void {
  showMainWindow()
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('ui:open-settings')
  }
}

export function toggleMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return
  const anyVisible =
    mainWindow.isVisible() ||
    [...detachedWindows.values()].some((win) => !win.isDestroyed() && win.isVisible())

  if (anyVisible) {
    const display = cursorDisplay()
    if (mainWindow.isVisible() && !intersects(mainWindow.getBounds(), display.workArea)) {
      // The widget is visible on another monitor. The first hotkey press
      // should bring it to the current screen instead of hiding it.
      mainWindow.setBounds(
        computeBounds(
          currentCorner,
          display.workArea,
          currentWidth,
          currentFixedHeight ?? lastAutoContentHeight
        )
      )
      applyRoundedShape(mainWindow)
      showMainWindow()
      return
    }
    hideMainWindow()
  } else {
    showMainWindow()
  }
}

function stopOpacityAnimation(win: BrowserWindow): void {
  const timer = windowOpacityAnimations.get(win)
  if (timer) {
    clearInterval(timer)
    windowOpacityAnimations.delete(win)
  }
}

function syncSingleWindowOpacity(win: BrowserWindow | null, animate = false): void {
  if (!win || win.isDestroyed()) return
  const isHovered = windowHoverState.get(win) ?? false
  const target = previewOpacity ?? (isHovered ? 1 : currentOpacity)

  if (!animate || previewOpacity !== null) {
    stopOpacityAnimation(win)
    try {
      win.setOpacity(target)
    } catch (error) {
      console.warn('[window] setOpacity не поддерживается платформой:', error)
    }
    return
  }

  let start = currentOpacity
  try {
    start = win.getOpacity()
  } catch {
    // Fallback if getOpacity is unsupported.
  }

  if (Math.abs(target - start) < 0.01) {
    stopOpacityAnimation(win)
    try {
      win.setOpacity(target)
    } catch {
      // Ignore.
    }
    return
  }

  stopOpacityAnimation(win)
  const startedAt = Date.now()
  const timer = setInterval(() => {
    if (win.isDestroyed()) {
      clearInterval(timer)
      windowOpacityAnimations.delete(win)
      return
    }
    const elapsed = Date.now() - startedAt
    const progress = Math.min(1, elapsed / OPACITY_TRANSITION_MS)
    const eased = 1 - Math.pow(1 - progress, 2)
    const next = start + (target - start) * eased
    try {
      win.setOpacity(next)
    } catch {
      stopOpacityAnimation(win)
      return
    }
    if (progress >= 1) {
      stopOpacityAnimation(win)
    }
  }, OPACITY_FRAME_MS)
  windowOpacityAnimations.set(win, timer)
}

function syncAllWindowsOpacity(): void {
  syncSingleWindowOpacity(mainWindow)
  for (const win of detachedWindows.values()) {
    syncSingleWindowOpacity(win)
  }
}

export function setWindowHover(hoveredValue: boolean, targetWin?: BrowserWindow | null): void {
  const win = targetWin ?? mainWindow
  if (!win || win.isDestroyed()) return
  if (windowHoverState.get(win) === hoveredValue) return
  windowHoverState.set(win, hoveredValue)
  syncSingleWindowOpacity(win, true)
}

export function setWindowPreviewOpacity(opacity: number | null): void {
  previewOpacity =
    typeof opacity === 'number' && Number.isFinite(opacity)
      ? Math.min(1, Math.max(0.55, opacity))
      : null
  syncAllWindowsOpacity()
}

function applyAlwaysOnTop(win: BrowserWindow, enabled: boolean): void {
  if (win.isDestroyed()) return
  if (enabled) {
    win.setAlwaysOnTop(true, 'screen-saver')
  } else {
    win.setAlwaysOnTop(false)
  }
}

export function applyWindowSettings(settings: Settings, reposition = false): void {
  currentOpacity = settings.opacity
  currentCorner = settings.corner
  currentAlwaysOnTop = settings.alwaysOnTop
  currentThemeMode = settings.themeMode ?? 'system'
  currentBackdropMaterial = settings.backdropMaterial ?? 'solid'
  nativeTheme.themeSource = currentThemeMode
  const resolved = resolveTheme(currentThemeMode)
  broadcastToOverlayWindows('theme:changed', resolved)
  currentWidth = clampInt(settings.windowWidth ?? WINDOW_WIDTH, MIN_WINDOW_WIDTH, MAX_WINDOW_WIDTH)
  currentFixedHeight =
    typeof settings.windowHeight === 'number' && Number.isFinite(settings.windowHeight)
      ? clampInt(settings.windowHeight, MIN_WINDOW_HEIGHT, MAX_WINDOW_HEIGHT)
      : null

  syncAllWindowsOpacity()

  if (mainWindow && !mainWindow.isDestroyed()) {
    applyWindowAppearance(mainWindow)
    applyAlwaysOnTop(mainWindow, settings.alwaysOnTop)

    if (reposition) {
      positionWindow(settings.corner)
    } else {
      const current = mainWindow.getBounds()
      const display = screen.getDisplayMatching(current)
      const workArea = display.workArea
      const maxH = Math.min(MAX_WINDOW_HEIGHT, workArea.height - EDGE_MARGIN * 2)
      const targetHeight =
        currentFixedHeight !== null
          ? clampInt(currentFixedHeight, MIN_WINDOW_HEIGHT, maxH)
          : clampInt(lastAutoContentHeight, MIN_CONTENT_HEIGHT, Math.min(WINDOW_HEIGHT, maxH))

      if (current.width !== currentWidth || (currentFixedHeight !== null && current.height !== targetHeight)) {
        const rightLimit = workArea.x + workArea.width - EDGE_MARGIN
        const rightOverflow = current.x + currentWidth - rightLimit
        const nextX =
          rightOverflow > 0 ? Math.max(workArea.x + EDGE_MARGIN, current.x - rightOverflow) : current.x
        mainWindow.setBounds({
          x: nextX,
          y: current.y,
          width: currentWidth,
          height: currentFixedHeight !== null ? targetHeight : current.height
        })
        applyRoundedShape(mainWindow)
      }
    }
  }

  for (const win of detachedWindows.values()) {
    applyAlwaysOnTop(win, settings.alwaysOnTop)
  }
}

function computeInitialDetachedBounds(
  section: WidgetSection,
  workArea: Rectangle,
  savedBounds?: WindowBounds | null
): WindowBounds {
  if (savedBounds) {
    const candidate: WindowBounds = {
      x: Math.round(savedBounds.x),
      y: Math.round(savedBounds.y),
      width: clampInt(savedBounds.width, MIN_DETACHED_WIDTH, MAX_WINDOW_WIDTH),
      height: clampInt(savedBounds.height, MIN_DETACHED_HEIGHT, MAX_WINDOW_HEIGHT)
    }
    if (hasVisibleArea(candidate)) return candidate
  }

  const width = clampInt(
    Math.min(currentWidth, DETACHED_WINDOW_WIDTH),
    MIN_DETACHED_WIDTH,
    Math.max(MIN_DETACHED_WIDTH, workArea.width - EDGE_MARGIN * 2)
  )
  const height = clampInt(
    DETACHED_WINDOW_HEIGHT,
    MIN_DETACHED_HEIGHT,
    Math.max(MIN_DETACHED_HEIGHT, workArea.height - EDGE_MARGIN * 2)
  )

  const mainBounds = mainWindow && !mainWindow.isDestroyed() ? mainWindow.getBounds() : null
  const mainOnRight = mainBounds
    ? mainBounds.x + mainBounds.width / 2 >= workArea.x + workArea.width / 2
    : !currentCorner.endsWith('left')

  const baseLeft = workArea.x + EDGE_MARGIN
  const baseRight = workArea.x + workArea.width - width - EDGE_MARGIN
  const x = mainOnRight ? baseLeft : baseRight

  const existingIndex = [...detachedWindows.keys()].filter((key) => key !== section).length
  const maxTop = Math.max(workArea.y + EDGE_MARGIN, workArea.y + workArea.height - height - EDGE_MARGIN)
  const cascadedY = workArea.y + EDGE_MARGIN + existingIndex * 56
  const y = Math.min(maxTop, cascadedY)

  return { x, y, width, height }
}

function loadRendererUrl(win: BrowserWindow, section?: WidgetSection): void {
  const devServerUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devServerUrl) {
    const url = new URL(devServerUrl)
    if (section) url.searchParams.set('section', section)
    void win.loadURL(url.toString())
  } else {
    const indexHtml = join(__dirname, '../renderer/index.html')
    if (section) {
      void win.loadFile(indexHtml, { query: { section } })
    } else {
      void win.loadFile(indexHtml)
    }
  }
}

function attachOverlayWindowGuards(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    void openExternalSafely(url).catch((error) => console.warn('[window] openExternal:', error))
    return { action: 'deny' }
  })

  win.webContents.on('will-navigate', (event, url) => {
    if (url === win.webContents.getURL()) return
    event.preventDefault()
    void openExternalSafely(url).catch((error) => console.warn('[window] navigation blocked:', error))
  })

  win.webContents.on('render-process-gone', (_event, details) => {
    console.error('[window] Renderer process gone:', details.reason)
  })
}

function createDetachedWindow(section: WidgetSection, settings: Settings): BrowserWindow {
  const existing = detachedWindows.get(section)
  if (existing && !existing.isDestroyed()) return existing

  const config = settings.detachedWindows?.[section]
  if (config?.manualHeight && config.bounds?.height) {
    detachedManualHeights.set(section, config.bounds.height)
  } else {
    detachedManualHeights.delete(section)
  }

  const display = cursorDisplay()
  const bounds = computeInitialDetachedBounds(section, display.workArea, config?.bounds)
  const iconPath = resourcePath('icon.png')
  const preloadPath = join(__dirname, '../preload/index.js')

  const win = new BrowserWindow({
    ...bounds,
    minWidth: MIN_DETACHED_WIDTH,
    maxWidth: MAX_WINDOW_WIDTH,
    minHeight: MIN_DETACHED_HEIGHT,
    maxHeight: MAX_WINDOW_HEIGHT,
    frame: false,
    thickFrame: false,
    transparent: false,
    backgroundColor: '#0b111e',
    show: false,
    resizable: true,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    autoHideMenuBar: true,
    roundedCorners: false,
    title: `Pulse — ${SECTION_LABELS[section]}`,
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

  detachedWindows.set(section, win)
  windowHoverState.set(win, false)
  applyRoundedShape(win)

  win.on('resize', () => {
    applyRoundedShape(win)
  })

  win.setMenuBarVisibility(false)
  applyWindowAppearance(win)
  applyAlwaysOnTop(win, settings.alwaysOnTop)
  syncSingleWindowOpacity(win)

  if (process.platform === 'darwin') {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  }

  let revealed = false
  const reveal = (): void => {
    if (revealed || win.isDestroyed()) return
    revealed = true
    // Respect overlay hidden state: if mainWindow exists and is already revealed & hidden, wait for showMainWindow.
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible() && mainWindowRevealed) {
      return
    }
    if (!hasVisibleArea(win.getBounds())) {
      win.setBounds(computeInitialDetachedBounds(section, cursorDisplay().workArea))
      applyRoundedShape(win)
    }
    win.showInactive()
    if (currentAlwaysOnTop) {
      win.setAlwaysOnTop(true, 'screen-saver')
    }
  }

  win.once('ready-to-show', reveal)
  win.webContents.once('did-finish-load', () => setTimeout(reveal, 500))
  setTimeout(reveal, 2500)

  win.on('hide', () => {
    windowHoverState.set(win, false)
    syncSingleWindowOpacity(win)
  })

  let moveSaveTimer: ReturnType<typeof setTimeout> | null = null
  win.on('moved', () => {
    if (win.isDestroyed()) return
    if (moveSaveTimer) clearTimeout(moveSaveTimer)
    moveSaveTimer = setTimeout(() => {
      if (win.isDestroyed()) return
      detachedCallbacks?.onBoundsChange(
        section,
        win.getBounds(),
        detachedManualHeights.has(section)
      )
    }, 350)
  })

  win.on('closed', () => {
    if (moveSaveTimer) {
      clearTimeout(moveSaveTimer)
      moveSaveTimer = null
    }
    if (detachedWindows.get(section) === win) {
      detachedWindows.delete(section)
    }
    const closedProgrammatically = programmaticClosing.has(section)
    programmaticClosing.delete(section)
    if (!quitting && !closedProgrammatically) {
      detachedCallbacks?.onClosedByUser(section)
    }
  })

  attachOverlayWindowGuards(win)
  loadRendererUrl(win, section)

  return win
}

function closeDetachedWindowProgrammatically(section: WidgetSection): void {
  const win = detachedWindows.get(section)
  if (!win) return
  detachedWindows.delete(section)
  if (win.isDestroyed()) return
  programmaticClosing.add(section)
  win.close()
}

function closeAllDetachedWindowsForQuit(): void {
  for (const section of [...detachedWindows.keys()]) {
    closeDetachedWindowProgrammatically(section)
  }
}

export function syncDetachedWindows(settings: Settings): void {
  const hidden = settings.hiddenSections ?? []
  for (const section of WIDGET_SECTIONS) {
    const config = settings.detachedWindows?.[section]
    const shouldBeOpen = Boolean(config?.detached) && !hidden.includes(section)
    const existing = detachedWindows.get(section)
    if (shouldBeOpen) {
      if (!existing || existing.isDestroyed()) {
        createDetachedWindow(section, settings)
      } else {
        if (config?.manualHeight && config.bounds?.height) {
          detachedManualHeights.set(section, config.bounds.height)
        } else if (!config?.manualHeight) {
          detachedManualHeights.delete(section)
        }
        applyAlwaysOnTop(existing, settings.alwaysOnTop)
        applyWindowAppearance(existing)
        syncSingleWindowOpacity(existing)
      }
    } else if (existing) {
      closeDetachedWindowProgrammatically(section)
    }
  }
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
    if (popupUrl.startsWith('https://') || popupUrl.startsWith('http://')) {
      void shell.openExternal(popupUrl).catch(() => undefined)
    }
    return { action: 'deny' }
  })

  source.webContents.on('will-navigate', (event, navUrl) => {
    if (!navUrl.startsWith('https://') && !navUrl.startsWith('http://')) {
      event.preventDefault()
    }
  })

  source.on('closed', () => sourceWindows.delete(source))
  const resolvedTarget =
    url.hostname.replace(/^www\./, '').toLowerCase() === 't.me' &&
    !url.pathname.startsWith('/s/')
      ? `https://t.me/s${url.pathname}${url.search}`
      : target
  void source.loadURL(resolvedTarget).catch((error) => console.warn('[source] load failed:', error))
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

let mainWindowRevealed = false

export function createMainWindow(
  settings: Settings,
  onPositionChange?: (position: { x: number; y: number }) => void
): BrowserWindow {
  currentOpacity = settings.opacity
  currentCorner = settings.corner
  currentAlwaysOnTop = settings.alwaysOnTop
  currentThemeMode = settings.themeMode ?? 'system'
  currentBackdropMaterial = settings.backdropMaterial ?? 'solid'
  nativeTheme.themeSource = currentThemeMode
  ensureThemeWatcher()
  currentWidth = clampInt(settings.windowWidth ?? WINDOW_WIDTH, MIN_WINDOW_WIDTH, MAX_WINDOW_WIDTH)
  currentFixedHeight =
    typeof settings.windowHeight === 'number' && Number.isFinite(settings.windowHeight)
      ? clampInt(settings.windowHeight, MIN_WINDOW_HEIGHT, MAX_WINDOW_HEIGHT)
      : null

  const display = cursorDisplay()
  const defaultBounds = computeBounds(
    settings.corner,
    display.workArea,
    currentWidth,
    currentFixedHeight ?? WINDOW_HEIGHT
  )
  const savedBounds = settings.windowPosition
    ? { ...defaultBounds, x: settings.windowPosition.x, y: settings.windowPosition.y }
    : null
  const bounds = savedBounds && hasVisibleArea(savedBounds) ? savedBounds : defaultBounds
  const iconPath = resourcePath('icon.png')
  const preloadPath = join(__dirname, '../preload/index.js')

  const window = new BrowserWindow({
    ...bounds,
    minWidth: MIN_WINDOW_WIDTH,
    maxWidth: MAX_WINDOW_WIDTH,
    minHeight: MIN_WINDOW_HEIGHT,
    maxHeight: MAX_WINDOW_HEIGHT,
    frame: false,
    thickFrame: false,
    // This Windows session cannot composite transparent Electron windows
    // (content stays invisible while still receiving mouse events). Use a solid
    // dark window background and whole-window opacity instead; it is reliable
    // and keeps the opacity slider functional.
    transparent: false,
    backgroundColor: '#0b111e',
    show: false,
    resizable: true,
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
  mainWindowRevealed = false
  windowHoverState.set(window, false)
  applyRoundedShape(window)

  window.on('resize', () => {
    applyRoundedShape(window)
  })

  window.setMenuBarVisibility(false)
  applyWindowAppearance(window)
  applyAlwaysOnTop(window, settings.alwaysOnTop)
  window.setOpacity(settings.opacity)

  if (process.platform === 'darwin') {
    window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  }

  const reveal = (): void => {
    if (mainWindowRevealed || window.isDestroyed()) return
    if (!hasVisibleArea(window.getBounds())) positionWindow(settings.corner)
    mainWindowRevealed = true
    window.show()
    showDetachedWindows()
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
    windowHoverState.set(window, false)
    syncSingleWindowOpacity(window)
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
      quitting = true
      closeAllDetachedWindowsForQuit()
      // Service windows may still exist; closing the widget must quit the app.
      app.quit()
    }
  })

  attachOverlayWindowGuards(window)
  loadRendererUrl(window)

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
