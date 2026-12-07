import { app, Menu, Tray, nativeImage } from 'electron'
import type { BrowserWindow, NativeImage } from 'electron'
import type { SettingsStore } from './settings'
import { HOTKEY } from '../shared/defaults'
import { resourcePath, resetWindowPosition, showMainWindow, toggleMainWindow } from './window'

let tray: Tray | null = null

function loadTrayImage(): NativeImage {
  const candidates = process.platform === 'win32' ? ['icon.png', 'tray.png'] : ['tray.png', 'icon.png']
  const size = process.platform === 'win32' ? 32 : 16
  for (const fileName of candidates) {
    const image = nativeImage.createFromPath(resourcePath(fileName))
    if (!image.isEmpty()) {
      return image.resize({ width: size, height: size, quality: 'best' })
    }
  }
  console.error('[tray] Не удалось загрузить ни tray.png, ни icon.png')
  return nativeImage.createEmpty()
}

export function createAppTray(window: BrowserWindow, store: SettingsStore, quit: () => void): Tray | null {
  const image = loadTrayImage()
  if (image.isEmpty()) return null

  try {
    tray = new Tray(image)
  } catch (error) {
    console.error('[tray] Не удалось создать иконку трея:', error)
    return null
  }

  if (process.platform === 'darwin') image.setTemplateImage(true)
  tray.setToolTip(`Pulse Overlay · ${HOTKEY}`)

  const rebuildMenu = (): void => {
    if (!tray) return
    const visible = window.isVisible()
    const menu = Menu.buildFromTemplate([
      {
        label: visible ? 'Скрыть виджет' : 'Показать виджет',
        click: () => toggleMainWindow()
      },
      {
        label: 'Настройки…',
        click: () => {
          showMainWindow()
          window.webContents.send('ui:open-settings')
        }
      },
      {
        label: 'Сбросить позицию',
        click: () => resetWindowPosition(store.get().corner)
      },
      { type: 'separator' },
      {
        label: `Скрыть/показать: ${HOTKEY.replace('CommandOrControl', 'Ctrl')}`,
        enabled: false
      },
      {
        label: 'Выход: Ctrl+Shift+Q',
        enabled: false
      },
      { type: 'separator' },
      {
        label: 'Выход',
        click: quit
      }
    ])
    tray.setContextMenu(menu)
  }

  rebuildMenu()
  tray.on('click', () => toggleMainWindow())
  tray.on('double-click', () => showMainWindow())
  window.on('show', rebuildMenu)
  window.on('hide', rebuildMenu)

  app.on('before-quit', () => {
    tray?.destroy()
    tray = null
  })

  console.log('[tray] ready')
  return tray
}
