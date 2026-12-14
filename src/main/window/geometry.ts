import { screen } from 'electron';
import type { BrowserWindow, Display, Rectangle } from 'electron';
import {
  DETACHED_WINDOW_HEIGHT,
  DETACHED_WINDOW_WIDTH,
  MAX_UI_SCALE,
  MAX_WINDOW_HEIGHT,
  MAX_WINDOW_WIDTH,
  MIN_DETACHED_HEIGHT,
  MIN_DETACHED_WIDTH,
  MIN_UI_SCALE,
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  WINDOW_HEIGHT,
  WINDOW_WIDTH,
} from '../../shared/defaults';
import type { Corner, WidgetSection, WindowBounds } from '../../shared/types';
import { isGlassBackdropActive } from './opacity';
import { getSectionForWindow, windowState } from './state';

export const EDGE_MARGIN = 16;
export const MIN_CONTENT_HEIGHT = 160;
const WINDOW_CORNER_RADIUS = 24;

export function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function computeAutoZoomFactor(workArea: Rectangle): number {
  const h = workArea.height;
  if (h < 900) {
    const raw = Math.max(0.8, h / 940);
    return Math.round(raw * 20) / 20;
  }
  if (h > 1220) {
    const raw = Math.min(1.35, 1 + (h - 1220) / 1400);
    return Math.round(raw * 20) / 20;
  }
  return 1;
}

export function resolveZoomFactor(
  uiScale: number | null | undefined,
  workArea: Rectangle
): number {
  if (typeof uiScale === 'number' && Number.isFinite(uiScale)) {
    return Math.min(MAX_UI_SCALE, Math.max(MIN_UI_SCALE, uiScale));
  }
  return computeAutoZoomFactor(workArea);
}

export function computeEffectiveWidth(
  requestedWidth: number,
  zoomFactor: number,
  workArea: Rectangle
): number {
  const maxW = Math.max(MIN_WINDOW_WIDTH, Math.min(MAX_WINDOW_WIDTH, workArea.width - EDGE_MARGIN * 2));
  const target = requestedWidth === WINDOW_WIDTH ? requestedWidth * zoomFactor : requestedWidth;
  return clampInt(target, MIN_WINDOW_WIDTH, maxW);
}

export function applyRoundedShape(win: BrowserWindow, radius = WINDOW_CORNER_RADIUS): void {
  if (win.isDestroyed()) return;
  // Windows 11 DWM Mica/Acrylic breaks when a custom SetWindowRgn (setShape) is applied.
  if (isGlassBackdropActive()) return;
  const { width, height } = win.getBounds();
  if (width <= radius * 2 || height <= radius * 2) return;

  const rects: Rectangle[] = [];
  for (let y = 0; y < radius; y += 1) {
    const dy = radius - y - 0.5;
    const inset = Math.max(0, Math.ceil(radius - Math.sqrt(radius * radius - dy * dy)));
    rects.push({ x: inset, y, width: Math.max(1, width - inset * 2), height: 1 });
  }

  rects.push({ x: 0, y: radius, width, height: height - radius * 2 });

  for (let i = 0; i < radius; i += 1) {
    const y = height - radius + i;
    const dy = i + 0.5;
    const inset = Math.max(0, Math.ceil(radius - Math.sqrt(radius * radius - dy * dy)));
    rects.push({ x: inset, y, width: Math.max(1, width - inset * 2), height: 1 });
  }

  try {
    win.setShape(rects);
  } catch (error) {
    console.warn('[window] setShape не поддерживается платформой:', error);
  }
}

export function computeBounds(
  corner: Corner,
  workArea: Rectangle,
  requestedWidth = windowState.currentWidth,
  requestedHeight?: number | null
): Rectangle {
  const maxW = Math.max(MIN_WINDOW_WIDTH, workArea.width - EDGE_MARGIN * 2);
  const maxH = Math.max(MIN_WINDOW_HEIGHT, workArea.height - EDGE_MARGIN * 2);
  const width = clampInt(requestedWidth, MIN_WINDOW_WIDTH, Math.min(MAX_WINDOW_WIDTH, maxW));
  const baseHeight = requestedHeight ?? windowState.currentFixedHeight ?? WINDOW_HEIGHT;
  const height = clampInt(baseHeight, MIN_WINDOW_HEIGHT, Math.min(MAX_WINDOW_HEIGHT, maxH));
  const left = workArea.x + EDGE_MARGIN;
  const right = workArea.x + workArea.width - width - EDGE_MARGIN;
  const top = workArea.y + EDGE_MARGIN;
  const bottom = workArea.y + workArea.height - height - EDGE_MARGIN;

  return {
    x: corner.endsWith('left') ? left : right,
    y: corner.startsWith('top') ? top : bottom,
    width,
    height,
  };
}

export function intersects(a: Rectangle, b: Rectangle): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

export function hasVisibleArea(bounds: Rectangle): boolean {
  return screen.getAllDisplays().some((display) => intersects(bounds, display.workArea));
}

export function cursorDisplay(): Display {
  return screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
}

export function positionWindow(corner: Corner): void {
  const { mainWindow } = windowState;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const display = cursorDisplay();
  const heightHint = windowState.currentFixedHeight ?? windowState.lastAutoContentHeight;
  mainWindow.setBounds(computeBounds(corner, display.workArea, windowState.currentWidth, heightHint));
  applyRoundedShape(mainWindow);
}

export function resetWindowPosition(corner: Corner): void {
  positionWindow(corner);
}

export function computeInitialDetachedBounds(
  section: WidgetSection,
  workArea: Rectangle,
  savedBounds?: WindowBounds | null
): WindowBounds {
  if (savedBounds) {
    const candidate: WindowBounds = {
      x: Math.round(savedBounds.x),
      y: Math.round(savedBounds.y),
      width: clampInt(savedBounds.width, MIN_DETACHED_WIDTH, MAX_WINDOW_WIDTH),
      height: clampInt(savedBounds.height, MIN_DETACHED_HEIGHT, MAX_WINDOW_HEIGHT),
    };
    if (hasVisibleArea(candidate)) return candidate;
  }

  const width = clampInt(
    Math.min(windowState.currentWidth, DETACHED_WINDOW_WIDTH),
    MIN_DETACHED_WIDTH,
    Math.max(MIN_DETACHED_WIDTH, workArea.width - EDGE_MARGIN * 2)
  );
  const height = clampInt(
    DETACHED_WINDOW_HEIGHT,
    MIN_DETACHED_HEIGHT,
    Math.max(MIN_DETACHED_HEIGHT, workArea.height - EDGE_MARGIN * 2)
  );

  const { mainWindow } = windowState;
  const mainBounds = mainWindow && !mainWindow.isDestroyed() ? mainWindow.getBounds() : null;
  const mainOnRight = mainBounds
    ? mainBounds.x + mainBounds.width / 2 >= workArea.x + workArea.width / 2
    : !windowState.currentCorner.endsWith('left');

  const baseLeft = workArea.x + EDGE_MARGIN;
  const baseRight = workArea.x + workArea.width - width - EDGE_MARGIN;
  const x = mainOnRight ? baseLeft : baseRight;

  const existingIndex = [...windowState.detachedWindows.keys()].filter(
    (key) => key !== section
  ).length;
  const maxTop = Math.max(
    workArea.y + EDGE_MARGIN,
    workArea.y + workArea.height - height - EDGE_MARGIN
  );
  const cascadedY = workArea.y + EDGE_MARGIN + existingIndex * 56;
  const y = Math.min(maxTop, cascadedY);

  return { x, y, width, height };
}

export function resizeWindowToContent(
  contentHeight: number,
  targetWin?: BrowserWindow | null,
  force = false
): void {
  const win = targetWin ?? windowState.mainWindow;
  if (!win || win.isDestroyed() || !Number.isFinite(contentHeight)) return;

  const section = getSectionForWindow(win);
  const current = win.getBounds();
  const display = screen.getDisplayMatching(current);
  const zoom = win.webContents.getZoomFactor() || windowState.currentZoomFactor || 1;
  const scaledHeight = contentHeight * zoom;
  const maxScreenHeight = Math.min(MAX_WINDOW_HEIGHT, display.workArea.height - EDGE_MARGIN * 2);

  if (section === null) {
    const clampedAuto = clampInt(scaledHeight, MIN_CONTENT_HEIGHT, maxScreenHeight);
    if (!force) {
      windowState.lastAutoContentHeight = clampedAuto;
    }

    let targetHeight: number;
    if (windowState.currentFixedHeight !== null) {
      if (force) {
        const needed = clampInt(scaledHeight, MIN_WINDOW_HEIGHT, maxScreenHeight);
        targetHeight = Math.max(Math.min(windowState.currentFixedHeight, maxScreenHeight), needed);
      } else {
        targetHeight = clampInt(windowState.currentFixedHeight, MIN_WINDOW_HEIGHT, maxScreenHeight);
      }
    } else {
      targetHeight = force
        ? clampInt(scaledHeight, MIN_CONTENT_HEIGHT, maxScreenHeight)
        : clampedAuto;
    }

    if (Math.abs(current.height - targetHeight) < 2) return;

    const bottomAnchored =
      current.y + current.height >= display.workArea.y + display.workArea.height - 4;
    win.setBounds({
      x: current.x,
      y: bottomAnchored ? current.y + current.height - targetHeight : current.y,
      width: current.width,
      height: targetHeight,
    });
    applyRoundedShape(win);
    return;
  }

  const manualHeight = windowState.detachedManualHeights.get(section);
  let targetHeight: number;
  if (typeof manualHeight === 'number') {
    if (force) {
      const needed = clampInt(scaledHeight, MIN_DETACHED_HEIGHT, maxScreenHeight);
      targetHeight = Math.max(Math.min(manualHeight, maxScreenHeight), needed);
    } else {
      targetHeight = clampInt(manualHeight, MIN_DETACHED_HEIGHT, maxScreenHeight);
    }
  } else {
    targetHeight = clampInt(scaledHeight, MIN_DETACHED_HEIGHT, maxScreenHeight);
  }

  if (Math.abs(current.height - targetHeight) < 2) return;

  const bottomAnchored =
    current.y + current.height >= display.workArea.y + display.workArea.height - 4;
  win.setBounds({
    x: current.x,
    y: bottomAnchored ? current.y + current.height - targetHeight : current.y,
    width: current.width,
    height: targetHeight,
  });
  applyRoundedShape(win);
}

export function getOverlayWindowBounds(targetWin?: BrowserWindow | null): WindowBounds {
  const win = targetWin ?? windowState.mainWindow;
  if (!win || win.isDestroyed()) {
    return {
      x: 0,
      y: 0,
      width: windowState.currentWidth,
      height: windowState.currentFixedHeight ?? WINDOW_HEIGHT,
    };
  }
  return win.getBounds();
}

export function setOverlayWindowBounds(
  targetWin: BrowserWindow | null,
  rawBounds: WindowBounds,
  options?: { manualHeight?: boolean }
): WindowBounds {
  const win = targetWin ?? windowState.mainWindow;
  if (!win || win.isDestroyed()) return rawBounds;

  const section = getSectionForWindow(win);
  const display = screen.getDisplayMatching(win.getBounds());
  const maxW = Math.min(MAX_WINDOW_WIDTH, Math.max(MIN_WINDOW_WIDTH, display.workArea.width - EDGE_MARGIN * 2));
  const maxH = Math.min(MAX_WINDOW_HEIGHT, Math.max(MIN_WINDOW_HEIGHT, display.workArea.height - EDGE_MARGIN * 2));
  const minW = section ? MIN_DETACHED_WIDTH : MIN_WINDOW_WIDTH;
  const minH = section ? MIN_DETACHED_HEIGHT : MIN_WINDOW_HEIGHT;
  const clamped: WindowBounds = {
    x: Math.round(rawBounds.x),
    y: Math.round(rawBounds.y),
    width: clampInt(rawBounds.width, minW, maxW),
    height: clampInt(rawBounds.height, minH, maxH),
  };

  if (section === null) {
    windowState.currentWidth = clamped.width;
    if (options?.manualHeight) {
      windowState.currentFixedHeight = clamped.height;
    }
  } else if (options?.manualHeight) {
    windowState.detachedManualHeights.set(section, clamped.height);
  }

  win.setBounds(clamped);
  applyRoundedShape(win);
  return clamped;
}
