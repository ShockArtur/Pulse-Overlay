import { app, BrowserWindow, nativeTheme, screen } from 'electron';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  MAX_WINDOW_HEIGHT,
  MAX_WINDOW_WIDTH,
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  WINDOW_HEIGHT,
  WINDOW_WIDTH,
} from '../../shared/defaults';
import type { Settings } from '../../shared/types';
import { broadcastToOverlayWindows } from './broadcast';
import {
  attachOverlayWindowGuards,
  closeAllDetachedWindowsForQuit,
  hideDetachedWindows,
  loadRendererUrl,
  showDetachedWindows,
} from './detachedWindows';
import {
  applyRoundedShape,
  clampInt,
  computeBounds,
  computeEffectiveWidth,
  cursorDisplay,
  EDGE_MARGIN,
  hasVisibleArea,
  intersects,
  MIN_CONTENT_HEIGHT,
  positionWindow,
  resolveZoomFactor,
} from './geometry';
import {
  applyAlwaysOnTop,
  applyWindowAppearance,
  ensureThemeWatcher,
  isGlassBackdropActive,
  isWindows11,
  resolveTheme,
  syncAllWindowsOpacity,
  syncSingleWindowOpacity,
} from './opacity';
import { resourcePath, windowState } from './state';

let displayListenersRegistered = false;

export function applyZoomToWindow(win: BrowserWindow, zoom: number): void {
  if (win.isDestroyed()) return;
  try {
    win.webContents.setZoomFactor(zoom);
  } catch {
    // Ignore zoom errors before webContents is ready.
  }
}

function syncAllWindowsZoom(zoom: number): void {
  windowState.currentZoomFactor = zoom;
  if (windowState.mainWindow && !windowState.mainWindow.isDestroyed()) {
    applyZoomToWindow(windowState.mainWindow, zoom);
  }
  for (const win of windowState.detachedWindows.values()) {
    applyZoomToWindow(win, zoom);
  }
}

function ensureDisplayListeners(): void {
  if (displayListenersRegistered) return;
  displayListenersRegistered = true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const handleDisplayChange = (): void => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      const { mainWindow } = windowState;
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (!hasVisibleArea(mainWindow.getBounds())) {
        positionWindow(windowState.currentCorner);
      }
      const display = screen.getDisplayMatching(mainWindow.getBounds());
      const nextZoom = resolveZoomFactor(windowState.currentUiScaleSetting, display.workArea);
      if (Math.abs(nextZoom - windowState.currentZoomFactor) > 0.001) {
        syncAllWindowsZoom(nextZoom);
      }
    }, 150);
  };
  screen.on('display-metrics-changed', handleDisplayChange);
  screen.on('display-removed', handleDisplayChange);
}

export function hideMainWindow(): void {
  hideDetachedWindows();
  if (windowState.mainWindow && !windowState.mainWindow.isDestroyed()) {
    windowState.mainWindow.hide();
  }
}

export function showMainWindow(): void {
  const { mainWindow } = windowState;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  const display = cursorDisplay();
  if (!intersects(mainWindow.getBounds(), display.workArea)) {
    mainWindow.setBounds(
      computeBounds(
        windowState.currentCorner,
        display.workArea,
        windowState.currentWidth,
        windowState.currentFixedHeight ?? windowState.lastAutoContentHeight
      )
    );
    applyRoundedShape(mainWindow);
  }
  showDetachedWindows();
  mainWindow.show();
  mainWindow.focus();
  mainWindow.moveTop();
}

export function openSettingsInMainWindow(): void {
  showMainWindow();
  if (windowState.mainWindow && !windowState.mainWindow.isDestroyed()) {
    windowState.mainWindow.webContents.send('ui:open-settings');
  }
}

export function toggleMainWindow(): void {
  const { mainWindow } = windowState;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const anyVisible =
    mainWindow.isVisible() ||
    [...windowState.detachedWindows.values()].some((win) => !win.isDestroyed() && win.isVisible());

  if (anyVisible) {
    const display = cursorDisplay();
    if (mainWindow.isVisible() && !intersects(mainWindow.getBounds(), display.workArea)) {
      mainWindow.setBounds(
        computeBounds(
          windowState.currentCorner,
          display.workArea,
          windowState.currentWidth,
          windowState.currentFixedHeight ?? windowState.lastAutoContentHeight
        )
      );
      applyRoundedShape(mainWindow);
      showMainWindow();
      return;
    }
    hideMainWindow();
  } else {
    showMainWindow();
  }
}

export function applyWindowSettings(settings: Settings, reposition = false): void {
  windowState.currentOpacity = settings.opacity;
  windowState.currentUiScaleSetting = settings.uiScale ?? null;
  windowState.currentCorner = settings.corner;
  windowState.currentAlwaysOnTop = settings.alwaysOnTop;
  windowState.currentThemeMode = settings.themeMode ?? 'system';
  windowState.currentBackdropMaterial = settings.backdropMaterial ?? 'solid';
  nativeTheme.themeSource = windowState.currentThemeMode;
  const resolved = resolveTheme(windowState.currentThemeMode);
  broadcastToOverlayWindows('theme:changed', resolved);

  const { mainWindow } = windowState;
  const targetDisplay =
    mainWindow && !mainWindow.isDestroyed()
      ? screen.getDisplayMatching(mainWindow.getBounds())
      : cursorDisplay();
  const nextZoom = resolveZoomFactor(windowState.currentUiScaleSetting, targetDisplay.workArea);
  syncAllWindowsZoom(nextZoom);

  windowState.currentWidth = computeEffectiveWidth(
    settings.windowWidth ?? WINDOW_WIDTH,
    nextZoom,
    targetDisplay.workArea
  );
  windowState.currentFixedHeight =
    typeof settings.windowHeight === 'number' && Number.isFinite(settings.windowHeight)
      ? clampInt(settings.windowHeight, MIN_WINDOW_HEIGHT, MAX_WINDOW_HEIGHT)
      : null;

  syncAllWindowsOpacity();

  if (mainWindow && !mainWindow.isDestroyed()) {
    applyWindowAppearance(mainWindow);
    applyRoundedShape(mainWindow);
    applyAlwaysOnTop(mainWindow, settings.alwaysOnTop);

    if (reposition) {
      positionWindow(settings.corner);
    } else {
      const current = mainWindow.getBounds();
      const display = screen.getDisplayMatching(current);
      const workArea = display.workArea;
      const maxH = Math.min(MAX_WINDOW_HEIGHT, workArea.height - EDGE_MARGIN * 2);
      const targetHeight =
        windowState.currentFixedHeight !== null
          ? clampInt(windowState.currentFixedHeight, MIN_WINDOW_HEIGHT, maxH)
          : clampInt(
              windowState.lastAutoContentHeight,
              MIN_CONTENT_HEIGHT,
              Math.min(WINDOW_HEIGHT, maxH)
            );

      if (
        current.width !== windowState.currentWidth ||
        (windowState.currentFixedHeight !== null && current.height !== targetHeight)
      ) {
        const rightLimit = workArea.x + workArea.width - EDGE_MARGIN;
        const rightOverflow = current.x + windowState.currentWidth - rightLimit;
        const nextX =
          rightOverflow > 0
            ? Math.max(workArea.x + EDGE_MARGIN, current.x - rightOverflow)
            : current.x;
        mainWindow.setBounds({
          x: nextX,
          y: current.y,
          width: windowState.currentWidth,
          height: windowState.currentFixedHeight !== null ? targetHeight : current.height,
        });
        applyRoundedShape(mainWindow);
      }
    }
  }

  for (const win of windowState.detachedWindows.values()) {
    applyWindowAppearance(win);
    applyRoundedShape(win);
    applyAlwaysOnTop(win, settings.alwaysOnTop);
  }
}

export function createMainWindow(
  settings: Settings,
  onPositionChange?: (position: { x: number; y: number }) => void
): BrowserWindow {
  windowState.currentOpacity = settings.opacity;
  windowState.currentUiScaleSetting = settings.uiScale ?? null;
  windowState.currentCorner = settings.corner;
  windowState.currentAlwaysOnTop = settings.alwaysOnTop;
  windowState.currentThemeMode = settings.themeMode ?? 'system';
  windowState.currentBackdropMaterial = settings.backdropMaterial ?? 'solid';
  nativeTheme.themeSource = windowState.currentThemeMode;
  ensureThemeWatcher();
  ensureDisplayListeners();

  const initialDisplay = settings.windowPosition
    ? screen.getDisplayNearestPoint(settings.windowPosition)
    : cursorDisplay();
  const initialZoom = resolveZoomFactor(windowState.currentUiScaleSetting, initialDisplay.workArea);
  windowState.currentZoomFactor = initialZoom;

  windowState.currentWidth = computeEffectiveWidth(
    settings.windowWidth ?? WINDOW_WIDTH,
    initialZoom,
    initialDisplay.workArea
  );
  windowState.currentFixedHeight =
    typeof settings.windowHeight === 'number' && Number.isFinite(settings.windowHeight)
      ? clampInt(settings.windowHeight, MIN_WINDOW_HEIGHT, MAX_WINDOW_HEIGHT)
      : null;

  const display = initialDisplay;
  const defaultBounds = computeBounds(
    settings.corner,
    display.workArea,
    windowState.currentWidth,
    windowState.currentFixedHeight ?? WINDOW_HEIGHT
  );
  const savedBounds = settings.windowPosition
    ? { ...defaultBounds, x: settings.windowPosition.x, y: settings.windowPosition.y }
    : null;
  const bounds = savedBounds && hasVisibleArea(savedBounds) ? savedBounds : defaultBounds;
  const iconPath = resourcePath('icon.png');
  const preloadPath = join(__dirname, '../preload/index.js');

  const win11 = isWindows11();
  const isGlass = isGlassBackdropActive();
  const win = new BrowserWindow({
    ...bounds,
    minWidth: MIN_WINDOW_WIDTH,
    maxWidth: MAX_WINDOW_WIDTH,
    minHeight: MIN_WINDOW_HEIGHT,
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
    skipTaskbar: false,
    hasShadow: win11,
    autoHideMenuBar: true,
    roundedCorners: win11,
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
      backgroundThrottling: false,
      zoomFactor: initialZoom,
    },
  });

  windowState.mainWindow = win;
  windowState.mainWindowRevealed = false;
  windowState.windowHoverState.set(win, false);
  applyRoundedShape(win);

  win.webContents.on('dom-ready', () => {
    applyZoomToWindow(win, windowState.currentZoomFactor);
  });

  win.on('resize', () => {
    applyRoundedShape(win);
  });

  win.setMenuBarVisibility(false);
  applyWindowAppearance(win);
  applyAlwaysOnTop(win, settings.alwaysOnTop);
  win.setOpacity(settings.opacity);

  if (process.platform === 'darwin') {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }

  const reveal = (): void => {
    if (windowState.mainWindowRevealed || win.isDestroyed()) return;
    if (!hasVisibleArea(win.getBounds())) positionWindow(settings.corner);
    windowState.mainWindowRevealed = true;
    win.show();
    showDetachedWindows();
  };

  win.once('ready-to-show', reveal);
  win.webContents.once('did-finish-load', () => setTimeout(reveal, 700));
  setTimeout(reveal, 3000);

  win.on('show', () => {
    if (!hasVisibleArea(win.getBounds())) positionWindow(settings.corner);
  });

  win.on('hide', () => {
    windowState.windowHoverState.set(win, false);
    syncSingleWindowOpacity(win);
  });

  let moveSaveTimer: ReturnType<typeof setTimeout> | null = null;
  win.on('moved', () => {
    if (win.isDestroyed()) return;
    if (windowState.currentUiScaleSetting === null) {
      const movedDisplay = screen.getDisplayMatching(win.getBounds());
      const nextZoom = resolveZoomFactor(null, movedDisplay.workArea);
      if (Math.abs(nextZoom - windowState.currentZoomFactor) > 0.001) {
        syncAllWindowsZoom(nextZoom);
      }
    }
    if (!onPositionChange) return;
    if (moveSaveTimer) clearTimeout(moveSaveTimer);
    moveSaveTimer = setTimeout(() => {
      if (win.isDestroyed()) return;
      const { x, y } = win.getBounds();
      onPositionChange({ x, y });
    }, 350);
  });

  win.on('closed', () => {
    if (moveSaveTimer) {
      clearTimeout(moveSaveTimer);
      moveSaveTimer = null;
    }
    if (windowState.mainWindow === win) {
      windowState.mainWindow = null;
      windowState.quitting = true;
      closeAllDetachedWindowsForQuit();
      app.quit();
    }
  });

  attachOverlayWindowGuards(win);
  loadRendererUrl(win);

  const screenshotPath = process.env['WIDGET_SCREENSHOT'];
  if (screenshotPath && !app.isPackaged) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        void win.webContents
          .capturePage()
          .then(async (image) => {
            await mkdir(dirname(screenshotPath), { recursive: true });
            await writeFile(screenshotPath, image.toPNG());
          })
          .catch((error) => console.error('[window] screenshot failed:', error))
          .finally(() => app.quit());
      }, 6000);
    });
  }

  return win;
}
