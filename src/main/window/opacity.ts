import { nativeTheme } from 'electron';
import type { BrowserWindow } from 'electron';
import { release } from 'node:os';
import type { ResolvedTheme, ThemeMode } from '../../shared/types';
import { broadcastToOverlayWindows } from './broadcast';
import { windowState } from './state';

const windowOpacityAnimations = new WeakMap<BrowserWindow, ReturnType<typeof setInterval>>();
const OPACITY_TRANSITION_MS = 150;
const OPACITY_FRAME_MS = 16;

let themeWatcherRegistered = false;

export function isWindows11(): boolean {
  if (process.platform !== 'win32') return false;
  const parts = release().split('.');
  const build = Number.parseInt(parts[2] ?? '0', 10);
  return Number.isFinite(build) && build >= 22000;
}

export function isGlassBackdropActive(): boolean {
  return (
    isWindows11() &&
    (windowState.currentBackdropMaterial === 'mica' ||
      windowState.currentBackdropMaterial === 'acrylic')
  );
}

export function resolveTheme(mode: ThemeMode = windowState.currentThemeMode): ResolvedTheme {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'dark';
  return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
}

export function applyWindowAppearance(win: BrowserWindow): void {
  if (win.isDestroyed()) return;
  const resolved = resolveTheme(windowState.currentThemeMode);
  const isGlass = isGlassBackdropActive();

  try {
    if (isGlass) {
      const material: 'mica' | 'acrylic' =
        windowState.currentBackdropMaterial === 'mica' ? 'mica' : 'acrylic';
      // Clear any custom Win32 region (SetWindowRgn) — it disables DWM Mica/Acrylic on Windows 11.
      try {
        win.setShape([]);
      } catch {
        // Ignore if unsupported.
      }
      win.setBackgroundColor('#00000000');
      win.setBackgroundMaterial(material);
    } else {
      if (isWindows11()) {
        try {
          win.setBackgroundMaterial('none');
        } catch {
          // Ignore on unsupported builds.
        }
      }
      win.setBackgroundColor(resolved === 'light' ? '#eef2f7' : '#0b111e');
    }
  } catch (error) {
    console.warn('[window] Не удалось применить тему/материал фона:', error);
  }
}

export function ensureThemeWatcher(): void {
  if (themeWatcherRegistered) return;
  themeWatcherRegistered = true;
  nativeTheme.on('updated', () => {
    const resolved = resolveTheme(windowState.currentThemeMode);
    if (windowState.mainWindow && !windowState.mainWindow.isDestroyed()) {
      applyWindowAppearance(windowState.mainWindow);
    }
    for (const win of windowState.detachedWindows.values()) {
      applyWindowAppearance(win);
    }
    broadcastToOverlayWindows('theme:changed', resolved);
  });
}

export function applyAlwaysOnTop(win: BrowserWindow, enabled: boolean): void {
  if (win.isDestroyed()) return;
  if (enabled) {
    win.setAlwaysOnTop(true, 'screen-saver');
  } else {
    win.setAlwaysOnTop(false);
  }
}

function stopOpacityAnimation(win: BrowserWindow): void {
  const timer = windowOpacityAnimations.get(win);
  if (timer) {
    clearInterval(timer);
    windowOpacityAnimations.delete(win);
  }
}

export function syncSingleWindowOpacity(win: BrowserWindow | null, animate = false): void {
  if (!win || win.isDestroyed()) return;
  const isHovered = windowState.windowHoverState.get(win) ?? false;
  const target = windowState.previewOpacity ?? (isHovered ? 1 : windowState.currentOpacity);

  if (!animate || windowState.previewOpacity !== null) {
    stopOpacityAnimation(win);
    try {
      win.setOpacity(target);
    } catch (error) {
      console.warn('[window] setOpacity не поддерживается платформой:', error);
    }
    return;
  }

  let start = windowState.currentOpacity;
  try {
    start = win.getOpacity();
  } catch {
    // Fallback if getOpacity is unsupported.
  }

  if (Math.abs(target - start) < 0.01) {
    stopOpacityAnimation(win);
    try {
      win.setOpacity(target);
    } catch {
      // Ignore.
    }
    return;
  }

  stopOpacityAnimation(win);
  const startedAt = Date.now();
  const timer = setInterval(() => {
    if (win.isDestroyed()) {
      clearInterval(timer);
      windowOpacityAnimations.delete(win);
      return;
    }
    const elapsed = Date.now() - startedAt;
    const progress = Math.min(1, elapsed / OPACITY_TRANSITION_MS);
    const eased = 1 - Math.pow(1 - progress, 2);
    const next = start + (target - start) * eased;
    try {
      win.setOpacity(next);
    } catch {
      stopOpacityAnimation(win);
      return;
    }
    if (progress >= 1) {
      stopOpacityAnimation(win);
    }
  }, OPACITY_FRAME_MS);
  windowOpacityAnimations.set(win, timer);
}

export function syncAllWindowsOpacity(): void {
  syncSingleWindowOpacity(windowState.mainWindow);
  for (const win of windowState.detachedWindows.values()) {
    syncSingleWindowOpacity(win);
  }
}

export function setWindowHover(hoveredValue: boolean, targetWin?: BrowserWindow | null): void {
  const win = targetWin ?? windowState.mainWindow;
  if (!win || win.isDestroyed()) return;
  if (windowState.windowHoverState.get(win) === hoveredValue) return;
  windowState.windowHoverState.set(win, hoveredValue);
  syncSingleWindowOpacity(win, true);
}

export function setWindowPreviewOpacity(opacity: number | null): void {
  windowState.previewOpacity =
    typeof opacity === 'number' && Number.isFinite(opacity)
      ? Math.min(1, Math.max(0.55, opacity))
      : null;
  syncAllWindowsOpacity();
}
