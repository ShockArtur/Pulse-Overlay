import { app } from 'electron';
import type { BrowserWindow } from 'electron';
import { join } from 'node:path';
import { DEFAULT_UI_SCALE, WINDOW_HEIGHT, WINDOW_WIDTH } from '../../shared/defaults';
import type {
  BackdropMaterial,
  Corner,
  ThemeMode,
  WidgetSection,
  WindowBounds,
} from '../../shared/types';

export interface DetachedWindowCallbacks {
  onBoundsChange: (section: WidgetSection, bounds: WindowBounds, manualHeight: boolean) => void;
  onClosedByUser: (section: WidgetSection) => void;
}

export const windowState = {
  mainWindow: null as BrowserWindow | null,
  mainWindowRevealed: false,
  detachedWindows: new Map<WidgetSection, BrowserWindow>(),
  detachedManualHeights: new Map<WidgetSection, number>(),
  programmaticClosing: new Set<WidgetSection>(),
  windowHoverState: new WeakMap<BrowserWindow, boolean>(),
  detachedCallbacks: null as DetachedWindowCallbacks | null,
  quitting: false,
  currentOpacity: 1,
  currentUiScale: DEFAULT_UI_SCALE,
  previewUiScale: null as number | null,
  currentAlwaysOnTop: true,
  previewOpacity: null as number | null,
  currentCorner: 'top-right' as Corner,
  currentWidth: WINDOW_WIDTH,
  currentFixedHeight: null as number | null,
  lastAutoContentHeight: WINDOW_HEIGHT,
  currentThemeMode: 'system' as ThemeMode,
  currentBackdropMaterial: 'solid' as BackdropMaterial,
};

export function getMainWindow(): BrowserWindow | null {
  return windowState.mainWindow;
}

export function getDetachedWindow(section: WidgetSection): BrowserWindow | null {
  const win = windowState.detachedWindows.get(section);
  return win && !win.isDestroyed() ? win : null;
}

export function getSectionForWindow(win: BrowserWindow | null): WidgetSection | null {
  if (!win) return null;
  for (const [section, candidate] of windowState.detachedWindows) {
    if (candidate === win) return section;
  }
  return null;
}

export function registerDetachedWindowCallbacks(callbacks: DetachedWindowCallbacks): void {
  windowState.detachedCallbacks = callbacks;
}

export function setQuitting(value: boolean): void {
  windowState.quitting = value;
}

export function isDetachedManualHeight(section: WidgetSection): boolean {
  return windowState.detachedManualHeights.has(section);
}

export function resourcePath(fileName: string): string {
  const base = app.isPackaged ? process.resourcesPath : join(__dirname, '../../resources');
  return join(base, fileName);
}
