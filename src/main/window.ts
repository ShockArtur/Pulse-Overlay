export type { DetachedWindowCallbacks } from './window/state';
export {
  getDetachedWindow,
  getMainWindow,
  getSectionForWindow,
  isDetachedManualHeight,
  registerDetachedWindowCallbacks,
  resourcePath,
  setQuitting,
} from './window/state';
export { broadcastToOverlayWindows } from './window/broadcast';
export {
  getOverlayWindowBounds,
  resetWindowPosition,
  resizeWindowToContent,
  setOverlayWindowBounds,
} from './window/geometry';
export { resolveTheme, setWindowHover, setWindowPreviewOpacity } from './window/opacity';
export { openExternalSafely, syncDetachedWindows } from './window/detachedWindows';
export {
  applyWindowSettings,
  createMainWindow,
  hideMainWindow,
  openSettingsInMainWindow,
  setWindowPreviewUiScale,
  showMainWindow,
  toggleMainWindow,
} from './window/mainWindow';
