import { windowState } from './state';

export function broadcastToOverlayWindows(channel: string, ...args: unknown[]): void {
  const { mainWindow, detachedWindows } = windowState;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, ...args);
  }
  for (const win of detachedWindows.values()) {
    if (!win.isDestroyed()) {
      win.webContents.send(channel, ...args);
    }
  }
}
