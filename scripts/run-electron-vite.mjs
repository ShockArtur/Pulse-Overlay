#!/usr/bin/env node
/**
 * Starts electron-vite with a clean environment.
 *
 * The DSH/CI shell can export ELECTRON_RUN_AS_NODE=1. In that mode Electron
 * behaves like plain Node, so `electron.app` is undefined and the window never
 * appears. The variable is stripped only for the child process, not globally.
 */
import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

const cli = resolve('node_modules/electron-vite/bin/electron-vite.js')
if (!existsSync(cli)) {
  console.error('electron-vite не найден. Выполните: npm install')
  process.exit(1)
}

const env = { ...process.env }
if (env.ELECTRON_RUN_AS_NODE) {
  console.log('[launcher] ELECTRON_RUN_AS_NODE найден — очищаю для Electron-процесса')
  delete env.ELECTRON_RUN_AS_NODE
}
// electron-vite passes this through as --no-sandbox. Required in restricted
// Windows/VDI sessions where the Chromium sandbox cannot initialize.
env.NO_SANDBOX = '1'

const child = spawn(process.execPath, [cli, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env,
  windowsHide: false
})

child.on('error', (error) => {
  console.error('[launcher] Не удалось запустить electron-vite:', error)
  process.exit(1)
})

child.on('exit', (code, signal) => {
  if (signal) {
    console.error(`[launcher] electron-vite остановлен сигналом ${signal}`)
    process.exit(1)
  }
  if (code !== 0) {
    console.error(
      '[launcher] Electron завершился без окна. Если это headless-сессия без explorer.exe/dwm.exe, ' +
        'запустите start.cmd на обычном рабочем столе. Для диагностики: ' +
        '$env:ELECTRON_ENABLE_LOGGING=1; .\\node_modules\\electron\\dist\\electron.exe . --enable-logging=stderr'
    )
  }
  process.exit(code ?? 1)
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal))
}
