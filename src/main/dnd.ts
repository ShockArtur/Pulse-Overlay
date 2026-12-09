import { spawn } from 'node:child_process'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import type { DndReason, DndSettings, DndStatus, Settings } from '../shared/types'
import { DEFAULT_DND_SETTINGS } from '../shared/defaults'
import { broadcastToOverlayWindows } from './window'

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/

export function normalizeDndSettings(input: unknown, fallback?: DndSettings): DndSettings {
  const base = fallback ?? DEFAULT_DND_SETTINGS
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ...base }
  }
  const obj = input as Record<string, unknown>

  const enabled = typeof obj.enabled === 'boolean' ? obj.enabled : base.enabled
  let until: string | null = base.until
  if ('until' in obj) {
    if (obj.until === null) {
      until = null
    } else if (typeof obj.until === 'string') {
      const ts = Date.parse(obj.until)
      until = Number.isFinite(ts) && ts > Date.now() ? new Date(ts).toISOString() : null
    }
  }

  const scheduleEnabled =
    typeof obj.scheduleEnabled === 'boolean' ? obj.scheduleEnabled : base.scheduleEnabled
  const scheduleStart =
    typeof obj.scheduleStart === 'string' && TIME_RE.test(obj.scheduleStart.trim())
      ? obj.scheduleStart.trim()
      : base.scheduleStart
  const scheduleEnd =
    typeof obj.scheduleEnd === 'string' && TIME_RE.test(obj.scheduleEnd.trim())
      ? obj.scheduleEnd.trim()
      : base.scheduleEnd
  const fullscreenAuto =
    typeof obj.fullscreenAuto === 'boolean' ? obj.fullscreenAuto : base.fullscreenAuto

  return {
    enabled,
    until,
    scheduleEnabled,
    scheduleStart,
    scheduleEnd,
    fullscreenAuto
  }
}

function parseMinutes(hhmm: string): number {
  const match = TIME_RE.exec(hhmm)
  if (!match) return 0
  return Number(match[1]) * 60 + Number(match[2])
}

export function isWithinSchedule(dnd: DndSettings, now = new Date()): boolean {
  if (!dnd.scheduleEnabled) return false
  const start = parseMinutes(dnd.scheduleStart)
  const end = parseMinutes(dnd.scheduleEnd)
  if (start === end) return false
  const current = now.getHours() * 60 + now.getMinutes()
  if (start < end) {
    return current >= start && current < end
  }
  // Overnight window, e.g. 23:00 .. 08:00
  return current >= start || current < end
}

export function computeTimerUntil(preset: '1h' | 'morning', now = new Date()): string {
  if (preset === '1h') {
    return new Date(now.getTime() + 60 * 60 * 1000).toISOString()
  }
  const target = new Date(now)
  target.setHours(8, 0, 0, 0)
  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1)
  }
  return target.toISOString()
}

let getSettingsFn: (() => Settings) | null = null
let onTimerExpiredFn: (() => Promise<void>) | null = null
let onStatusChangeFn: ((status: DndStatus) => void) | null = null

let fullscreenDetected = false
let lastStatusKey = ''
let tickTimer: ReturnType<typeof setInterval> | null = null
let fsWorker: ChildProcessWithoutNullStreams | null = null
let fsRestartTimer: ReturnType<typeof setTimeout> | null = null
let disposed = false

function buildFullscreenProbeScript(): string {
  return `
$ProgressPreference = 'SilentlyContinue'
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class PulseQuns {
  [DllImport("shell32.dll")]
  public static extern int SHQueryUserNotificationState(out int state);
}
"@
$last = -1
while ($true) {
  $state = 0
  $hr = [PulseQuns]::SHQueryUserNotificationState([ref]$state)
  if ($hr -eq 0 -and $state -ne $last) {
    $last = $state
    [Console]::Out.WriteLine($state)
    [Console]::Out.Flush()
  }
  Start-Sleep -Milliseconds 3500
}
`
}

function stopFullscreenWatcher(): void {
  if (fsRestartTimer) {
    clearTimeout(fsRestartTimer)
    fsRestartTimer = null
  }
  if (fsWorker) {
    const active = fsWorker
    fsWorker = null
    try {
      active.kill()
    } catch {
      // Ignore child termination errors.
    }
  }
  fullscreenDetected = false
}

function startFullscreenWatcher(): void {
  if (process.platform !== 'win32' || fsWorker || disposed) return
  const encoded = Buffer.from(buildFullscreenProbeScript(), 'utf16le').toString('base64')
  let child: ChildProcessWithoutNullStreams
  try {
    child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true }
    )
  } catch {
    return
  }

  fsWorker = child
  const rl = createInterface({ input: child.stdout })
  rl.on('line', (line) => {
    const state = Number(line.trim())
    if (!Number.isFinite(state)) return
    // QUNS_BUSY = 2, QUNS_RUNNING_D3D_FULL_SCREEN = 3, QUNS_PRESENTATION_MODE = 4, QUNS_QUIET_TIME = 6
    const nextDetected = state === 2 || state === 3 || state === 4 || state === 6
    if (nextDetected !== fullscreenDetected) {
      fullscreenDetected = nextDetected
      evaluateDndStatus()
    }
  })

  child.on('close', () => {
    rl.close()
    if (fsWorker === child) {
      fsWorker = null
    }
    const dnd = getSettingsFn?.().dnd
    if (!disposed && dnd?.fullscreenAuto) {
      fsRestartTimer = setTimeout(() => {
        fsRestartTimer = null
        startFullscreenWatcher()
      }, 6000)
    }
  })
}

export function getDndStatus(): DndStatus {
  const dnd = getSettingsFn?.().dnd ?? DEFAULT_DND_SETTINGS
  const now = Date.now()
  const reasons: DndReason[] = []

  if (dnd.enabled) reasons.push('manual')

  let activeUntil: string | null = null
  if (dnd.until) {
    const ts = Date.parse(dnd.until)
    if (Number.isFinite(ts) && ts > now) {
      reasons.push('timer')
      activeUntil = dnd.until
    }
  }

  if (isWithinSchedule(dnd, new Date(now))) {
    reasons.push('schedule')
  }

  if (dnd.fullscreenAuto && fullscreenDetected) {
    reasons.push('fullscreen')
  }

  return {
    active: reasons.length > 0,
    reasons,
    until: activeUntil
  }
}

export function evaluateDndStatus(): DndStatus {
  const dnd = getSettingsFn?.().dnd
  if (dnd?.until) {
    const ts = Date.parse(dnd.until)
    if (!Number.isFinite(ts) || ts <= Date.now()) {
      void onTimerExpiredFn?.().catch(() => undefined)
    }
  }

  const status = getDndStatus()
  const key = JSON.stringify(status)
  if (key !== lastStatusKey) {
    lastStatusKey = key
    broadcastToOverlayWindows('dnd:update', status)
    onStatusChangeFn?.(status)
  }
  return status
}

export function syncDndWatchers(dnd: DndSettings): void {
  if (dnd.fullscreenAuto) {
    startFullscreenWatcher()
  } else {
    stopFullscreenWatcher()
  }
  evaluateDndStatus()
}

export function initDndManager(options: {
  getSettings: () => Settings
  onTimerExpired: () => Promise<void>
  onStatusChange?: (status: DndStatus) => void
}): void {
  getSettingsFn = options.getSettings
  onTimerExpiredFn = options.onTimerExpired
  onStatusChangeFn = options.onStatusChange ?? null

  const current = options.getSettings().dnd ?? DEFAULT_DND_SETTINGS
  syncDndWatchers(current)

  if (!tickTimer) {
    tickTimer = setInterval(() => {
      evaluateDndStatus()
    }, 15_000)
  }
}

export function disposeDndManager(): void {
  disposed = true
  if (tickTimer) {
    clearInterval(tickTimer)
    tickTimer = null
  }
  stopFullscreenWatcher()
}
