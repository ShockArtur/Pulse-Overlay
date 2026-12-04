#!/usr/bin/env node
/**
 * Launches the already packaged Windows build with ELECTRON_RUN_AS_NODE stripped.
 * Run `npm run pack` first. The app stays alive after this script exits.
 */
import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

const executable = resolve('dist/win-unpacked/Pulse Overlay.exe')
if (!existsSync(executable)) {
  console.error('Сборка не найдена. Сначала выполните: npm run pack')
  process.exit(1)
}

const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE

const child = spawn(executable, ['--no-sandbox', '--disable-gpu'], {
  detached: true,
  stdio: 'ignore',
  env,
  windowsHide: false
})
child.on('error', (error) => {
  console.error('[launcher] Не удалось запустить приложение:', error)
  process.exit(1)
})
child.unref()
console.log(`Pulse Overlay запущен (PID ${child.pid}).`)
