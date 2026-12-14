import { app, BrowserWindow, shell } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  MAX_WINDOW_HEIGHT,
  MAX_WINDOW_WIDTH,
  MIN_DETACHED_HEIGHT,
  MIN_DETACHED_WIDTH,
  SECTION_LABELS,
} from '../../shared/defaults';
import { WIDGET_SECTIONS } from '../../shared/types';
import type { Settings, WidgetSection } from '../../shared/types';
import {
  applyRoundedShape,
  computeInitialDetachedBounds,
  cursorDisplay,
  hasVisibleArea,
} from './geometry';
import {
  applyAlwaysOnTop,
  applyWindowAppearance,
  isGlassBackdropActive,
  isWindows11,
  syncSingleWindowOpacity,
} from './opacity';
import { resourcePath, windowState } from './state';

const sourceWindows = new Set<BrowserWindow>();

function openSourceWindow(url: URL): void {
  const target = url.toString();
  for (const existing of sourceWindows) {
    if (!existing.isDestroyed() && existing.webContents.getURL() === target) {
      existing.show();
      existing.focus();
      return;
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
      spellcheck: false,
    },
  });

  sourceWindows.add(source);
  source.setMenuBarVisibility(false);
  source.once('ready-to-show', () => source.show());
  source.webContents.once('did-finish-load', () => {
    if (!source.isDestroyed() && !source.isVisible()) source.show();
  });
  setTimeout(() => {
    if (!source.isDestroyed() && !source.isVisible()) source.show();
  }, 2500);

  source.webContents.setWindowOpenHandler(({ url: popupUrl }) => {
    if (popupUrl.startsWith('https://') || popupUrl.startsWith('http://')) {
      void shell.openExternal(popupUrl).catch(() => undefined);
    }
    return { action: 'deny' };
  });

  source.webContents.on('will-navigate', (event, navUrl) => {
    if (!navUrl.startsWith('https://') && !navUrl.startsWith('http://')) {
      event.preventDefault();
    }
  });

  source.on('closed', () => sourceWindows.delete(source));
  const resolvedTarget =
    url.hostname.replace(/^www\./, '').toLowerCase() === 't.me' &&
    !url.pathname.startsWith('/s/')
      ? `https://t.me/s${url.pathname}${url.search}`
      : target;
  void source.loadURL(resolvedTarget).catch((error) => console.warn('[source] load failed:', error));
}

export async function openExternalSafely(rawUrl: string): Promise<void> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('Некорректная ссылка');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('Разрешены только http(s)-ссылки');
  }
  openSourceWindow(url);
}

export function loadRendererUrl(win: BrowserWindow, section?: WidgetSection): void {
  const devServerUrl = process.env['ELECTRON_RENDERER_URL'];
  if (!app.isPackaged && devServerUrl) {
    const url = new URL(devServerUrl);
    if (section) url.searchParams.set('section', section);
    void win.loadURL(url.toString());
  } else {
    const indexHtml = join(__dirname, '../renderer/index.html');
    if (section) {
      void win.loadFile(indexHtml, { query: { section } });
    } else {
      void win.loadFile(indexHtml);
    }
  }
}

export function attachOverlayWindowGuards(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    void openExternalSafely(url).catch((error) => console.warn('[window] openExternal:', error));
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (url === win.webContents.getURL()) return;
    event.preventDefault();
    void openExternalSafely(url).catch((error) =>
      console.warn('[window] navigation blocked:', error)
    );
  });

  win.webContents.on('render-process-gone', (_event, details) => {
    console.error('[window] Renderer process gone:', details.reason);
  });
}

export function showDetachedWindows(): void {
  const display = cursorDisplay();
  for (const [section, win] of windowState.detachedWindows) {
    if (win.isDestroyed()) continue;
    if (win.isMinimized()) win.restore();
    if (!hasVisibleArea(win.getBounds())) {
      const next = computeInitialDetachedBounds(section, display.workArea);
      win.setBounds(next);
      applyRoundedShape(win);
    }
    win.showInactive();
    if (windowState.currentAlwaysOnTop) {
      win.setAlwaysOnTop(true, 'screen-saver');
    }
  }
}

export function hideDetachedWindows(): void {
  for (const win of windowState.detachedWindows.values()) {
    if (win.isDestroyed()) continue;
    windowState.windowHoverState.set(win, false);
    if (win.isVisible()) win.hide();
  }
}

function createDetachedWindow(section: WidgetSection, settings: Settings): BrowserWindow {
  const existing = windowState.detachedWindows.get(section);
  if (existing && !existing.isDestroyed()) return existing;

  const config = settings.detachedWindows?.[section];
  if (config?.manualHeight && config.bounds?.height) {
    windowState.detachedManualHeights.set(section, config.bounds.height);
  } else {
    windowState.detachedManualHeights.delete(section);
  }

  const display = cursorDisplay();
  const bounds = computeInitialDetachedBounds(section, display.workArea, config?.bounds);
  const iconPath = resourcePath('icon.png');
  const preloadPath = join(__dirname, '../preload/index.js');

  const win11 = isWindows11();
  const isGlass = isGlassBackdropActive();
  const win = new BrowserWindow({
    ...bounds,
    minWidth: MIN_DETACHED_WIDTH,
    maxWidth: MAX_WINDOW_WIDTH,
    minHeight: MIN_DETACHED_HEIGHT,
    maxHeight: MAX_WINDOW_HEIGHT,
    frame: false,
    thickFrame: win11,
    transparent: false,
    backgroundColor: isGlass ? '#00000000' : '#0b111e',
    ...(isGlass
      ? {
          backgroundMaterial:
            windowState.currentBackdropMaterial === 'mica' ? 'mica' : 'acrylic',
        }
      : {}),
    show: false,
    resizable: true,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: win11,
    autoHideMenuBar: true,
    roundedCorners: win11,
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
      backgroundThrottling: false,
      zoomFactor: windowState.previewUiScale ?? windowState.currentUiScale,
    },
  });

  win.webContents.on('dom-ready', () => {
    if (!win.isDestroyed()) {
      const zoom = windowState.previewUiScale ?? windowState.currentUiScale;
      try {
        win.webContents.setZoomFactor(zoom);
        win.webContents.send('window:zoom-changed', zoom);
      } catch {
        // Ignore zoom errors before webContents is ready.
      }
    }
  });

  windowState.detachedWindows.set(section, win);
  windowState.windowHoverState.set(win, false);
  applyRoundedShape(win);

  win.on('resize', () => {
    applyRoundedShape(win);
  });

  win.setMenuBarVisibility(false);
  applyWindowAppearance(win);
  applyAlwaysOnTop(win, settings.alwaysOnTop);
  syncSingleWindowOpacity(win);

  if (process.platform === 'darwin') {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }

  let revealed = false;
  const reveal = (): void => {
    if (revealed || win.isDestroyed()) return;
    revealed = true;
    const { mainWindow, mainWindowRevealed } = windowState;
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible() && mainWindowRevealed) {
      return;
    }
    if (!hasVisibleArea(win.getBounds())) {
      win.setBounds(computeInitialDetachedBounds(section, cursorDisplay().workArea));
      applyRoundedShape(win);
    }
    win.showInactive();
    if (windowState.currentAlwaysOnTop) {
      win.setAlwaysOnTop(true, 'screen-saver');
    }
  };

  win.once('ready-to-show', reveal);
  win.webContents.once('did-finish-load', () => setTimeout(reveal, 500));
  setTimeout(reveal, 2500);

  win.on('hide', () => {
    windowState.windowHoverState.set(win, false);
    syncSingleWindowOpacity(win);
  });

  let moveSaveTimer: ReturnType<typeof setTimeout> | null = null;
  win.on('moved', () => {
    if (win.isDestroyed()) return;
    if (moveSaveTimer) clearTimeout(moveSaveTimer);
    moveSaveTimer = setTimeout(() => {
      if (win.isDestroyed()) return;
      windowState.detachedCallbacks?.onBoundsChange(
        section,
        win.getBounds(),
        windowState.detachedManualHeights.has(section)
      );
    }, 350);
  });

  win.on('closed', () => {
    if (moveSaveTimer) {
      clearTimeout(moveSaveTimer);
      moveSaveTimer = null;
    }
    if (windowState.detachedWindows.get(section) === win) {
      windowState.detachedWindows.delete(section);
    }
    const closedProgrammatically = windowState.programmaticClosing.has(section);
    windowState.programmaticClosing.delete(section);
    if (!windowState.quitting && !closedProgrammatically) {
      windowState.detachedCallbacks?.onClosedByUser(section);
    }
  });

  attachOverlayWindowGuards(win);
  loadRendererUrl(win, section);

  return win;
}

function closeDetachedWindowProgrammatically(section: WidgetSection): void {
  const win = windowState.detachedWindows.get(section);
  if (!win) return;
  windowState.detachedWindows.delete(section);
  if (win.isDestroyed()) return;
  windowState.programmaticClosing.add(section);
  win.close();
}

export function closeAllDetachedWindowsForQuit(): void {
  for (const section of [...windowState.detachedWindows.keys()]) {
    closeDetachedWindowProgrammatically(section);
  }
}

export function syncDetachedWindows(settings: Settings): void {
  const hidden = settings.hiddenSections ?? [];
  for (const section of WIDGET_SECTIONS) {
    const config = settings.detachedWindows?.[section];
    const shouldBeOpen = Boolean(config?.detached) && !hidden.includes(section);
    const existing = windowState.detachedWindows.get(section);
    if (shouldBeOpen) {
      if (!existing || existing.isDestroyed()) {
        createDetachedWindow(section, settings);
      } else {
        if (config?.manualHeight && config.bounds?.height) {
          windowState.detachedManualHeights.set(section, config.bounds.height);
        } else if (!config?.manualHeight) {
          windowState.detachedManualHeights.delete(section);
        }
        applyAlwaysOnTop(existing, settings.alwaysOnTop);
        applyWindowAppearance(existing);
        syncSingleWindowOpacity(existing);
      }
    } else if (existing) {
      closeDetachedWindowProgrammatically(section);
    }
  }
}
