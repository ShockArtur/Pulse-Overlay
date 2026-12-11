import { shell } from 'electron'
import { spawn } from 'node:child_process'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import { WEB_SERVICES } from '../shared/types'
import type {
  Settings,
  SystemIntegrationStatus,
  SystemNotificationAccess,
  SystemNotificationFilter,
  SystemNotificationItem,
  SystemNotificationsSnapshot,
  WebServiceId
} from '../shared/types'
import {
  clearSystemHistory,
  getSystemHistory,
  pushSystemItem
} from './messageHistory'
import type { StoredSystemItem } from './messageHistory'
import { broadcastToOverlayWindows } from './window'

interface RawWinToast {
  id: number
  createdAt: string
  appId: string
  appName: string
  texts: string[]
}

const MAX_RAW_TOASTS = 80
const MAX_EMITTED_ITEMS = 60

const BROWSER_RE =
  /\b(chrome|chromium|msedge|edge|yandex|яндекс|firefox|mozilla|brave|opera|vivaldi|waterfox|arc)\b/i
const DOMAIN_ONLY_RE = /^(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,10}(?::\d+)?(?:\/[^\s]*)?$/i

let worker: ChildProcessWithoutNullStreams | null = null
let desiredRunning = false
let disposed = false
let restartTimer: ReturnType<typeof setTimeout> | null = null
let settingsGetter: (() => Settings) | null = null

let cachedAccess: SystemNotificationAccess =
  process.platform === 'win32' ? 'unspecified' : 'unsupported'
let lastErrorMessage: string | null = null
let probePromise: Promise<SystemNotificationAccess> | null = null

const rawToasts = new Map<number, RawWinToast>()
const clearedToastIds = new Set<number>()
const clearedByMessenger: Record<WebServiceId, Set<number>> = {
  max: new Set<number>(),
  telegram: new Set<number>(),
  vk: new Set<number>(),
  whatsapp: new Set<number>()
}

function buildPowerShellScript(mode: 'probe' | 'request' | 'listen'): string {
  const accessCall =
    mode === 'probe' ? '$listener.GetAccessStatus()' : 'Await-WinRT ($listener.RequestAccessAsync()) ([Windows.UI.Notifications.Management.UserNotificationListenerAccessStatus])'

  return `
$ProgressPreference = 'SilentlyContinue'
$WarningPreference = 'SilentlyContinue'
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function Write-Json($payload) {
  $json = $payload | ConvertTo-Json -Compress -Depth 5
  [Console]::Out.WriteLine($json)
  [Console]::Out.Flush()
}

try {
  [void][Windows.UI.Notifications.Management.UserNotificationListener, Windows.UI.Notifications, ContentType = WindowsRuntime]
  [void][Windows.UI.Notifications.Management.UserNotificationListenerAccessStatus, Windows.UI.Notifications, ContentType = WindowsRuntime]
  [void][Windows.UI.Notifications.NotificationKinds, Windows.UI.Notifications, ContentType = WindowsRuntime]
  [void][Windows.UI.Notifications.KnownNotificationBindings, Windows.UI.Notifications, ContentType = WindowsRuntime]
  Add-Type -AssemblyName System.Runtime.WindowsRuntime

  $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'
  })[0]

  function Await-WinRT($op, [Type]$resultType) {
    $task = $asTaskGeneric.MakeGenericMethod($resultType).Invoke($null, @($op))
    if (-not $task.Wait(6000)) {
      throw 'WinRT async timeout'
    }
    return $task.Result
  }

  $listener = [Windows.UI.Notifications.Management.UserNotificationListener]::Current
  $access = ${accessCall}
  $accessStr = "$access"
  Write-Json @{ type = 'status'; access = $accessStr }

  if ('${mode}' -ne 'listen' -or $accessStr -ne 'Allowed') {
    exit 0
  }

  $listType = [System.Collections.Generic.IReadOnlyList[Windows.UI.Notifications.UserNotification]]
  $seen = [System.Collections.Generic.HashSet[uint32]]::new()

  while ($true) {
    $currentAccess = "$($listener.GetAccessStatus())"
    if ($currentAccess -ne 'Allowed') {
      Write-Json @{ type = 'status'; access = $currentAccess }
      break
    }

    $items = @(Await-WinRT ($listener.GetNotificationsAsync([Windows.UI.Notifications.NotificationKinds]::Toast)) $listType)
    $liveIds = [System.Collections.Generic.HashSet[uint32]]::new()

    foreach ($n in $items) {
      if ($null -eq $n) { continue }
      [void]$liveIds.Add($n.Id)
      if ($seen.Contains($n.Id)) { continue }
      [void]$seen.Add($n.Id)

      $aumid = ''
      $displayName = ''
      try { if ($null -ne $n.AppInfo) { $aumid = "$($n.AppInfo.AppUserModelId)" } } catch {}
      try { if ($null -ne $n.AppInfo -and $null -ne $n.AppInfo.DisplayInfo) { $displayName = "$($n.AppInfo.DisplayInfo.DisplayName)" } } catch {}

      $createdIso = [DateTime]::UtcNow.ToString('o')
      try { $createdIso = $n.CreationTime.ToUniversalTime().ToString('o') } catch {}

      $texts = @()
      try {
        $binding = $n.Notification.Visual.GetBinding([Windows.UI.Notifications.KnownNotificationBindings]::ToastGeneric)
        if ($null -ne $binding) {
          foreach ($el in @($binding.GetTextElements())) {
            if ($null -ne $el -and $null -ne $el.Text) {
              $texts += "$($el.Text)"
            }
          }
        }
      } catch {}

      Write-Json @{
        type = 'toast'
        id = [uint32]$n.Id
        createdAt = $createdIso
        appId = $aumid
        appName = $displayName
        texts = $texts
      }
    }

    if ($seen.Count -gt 1500) {
      $seen.IntersectWith($liveIds)
    }

    Start-Sleep -Milliseconds 1200
  }
} catch {
  Write-Json @{ type = 'error'; message = "$($_.Exception.Message)" }
  exit 1
}
`
}

function encodePowerShellCommand(script: string): string {
  return Buffer.from(script, 'utf16le').toString('base64')
}

function mapAccessString(raw: unknown): SystemNotificationAccess {
  const normalized = typeof raw === 'string' ? raw.trim().toLowerCase() : ''
  if (normalized === 'allowed') return 'allowed'
  if (normalized === 'denied') return 'denied'
  if (normalized === 'unspecified') return 'unspecified'
  return 'unsupported'
}

function buildStatusObject(access: SystemNotificationAccess): SystemIntegrationStatus {
  if (process.platform !== 'win32') {
    return {
      available: false,
      configured: false,
      access: 'unsupported',
      running: false,
      reason:
        process.platform === 'darwin'
          ? 'Чтение системных уведомлений через WinRT доступно только на Windows 10/11.'
          : 'Системный перехват уведомлений реализован для Windows 10/11 (UserNotificationListener).'
    }
  }

  const isRunning = worker !== null

  switch (access) {
    case 'allowed':
      return {
        available: true,
        configured: true,
        access: 'allowed',
        running: isRunning,
        reason: isRunning
          ? 'Слушатель Windows активен: уведомления перехватываются в реальном времени.'
          : 'Доступ к уведомлениям Windows разрешён (WinRT UserNotificationListener).'
      }
    case 'denied':
      return {
        available: false,
        configured: true,
        access: 'denied',
        running: false,
        reason:
          'Доступ к уведомлениям запрещён в Windows. Включите «Доступ к уведомлениям» в разделе Параметры → Конфиденциальность и защита → Уведомления.'
      }
    case 'unspecified':
      return {
        available: true,
        configured: false,
        access: 'unspecified',
        running: isRunning,
        reason:
          'Нажмите «Проверить доступ» или выберите источник «Система (Windows)», чтобы запросить доступ к уведомлениям ОС.'
      }
    default:
      return {
        available: false,
        configured: false,
        access: 'unsupported',
        running: false,
        reason:
          lastErrorMessage ??
          'WinRT UserNotificationListener недоступен в этой сборке Windows.'
      }
  }
}

function detectMessengerFromKeyword(text: string): WebServiceId | null {
  const lower = text.toLowerCase()
  if (
    lower.includes('telegram') ||
    lower.includes('unigram') ||
    lower.includes('ayugram') ||
    lower.includes('64gram') ||
    lower.includes('kotatogram') ||
    lower.includes('nekogram') ||
    lower.includes('forkgram') ||
    lower.includes('t.me') ||
    lower.includes('телеграм')
  ) {
    return 'telegram'
  }
  if (lower.includes('whatsapp') || lower.includes('ватсап') || lower.includes('вотсап')) {
    return 'whatsapp'
  }
  if (
    lower.includes('vk.com') ||
    lower.includes('vk.me') ||
    lower.includes('vk.ru') ||
    lower.includes('vkontakte') ||
    lower.includes('вконтакте') ||
    lower.includes('vkmessenger') ||
    lower.includes('vk.messenger') ||
    lower.includes('vk мессенджер') ||
    lower.includes('vk messenger') ||
    lower.includes('sferum') ||
    lower.includes('сферум') ||
    /(?:^|[\s._!\\/-])vk(?:$|[\s._!\\/-])/i.test(lower)
  ) {
    return 'vk'
  }
  if (
    lower.includes('max.ru') ||
    lower.includes('oneme') ||
    lower.includes('max мессенджер') ||
    lower.includes('max messenger') ||
    /(?:^|[\s._!\\/-])max(?:$|[\s._!\\/-])/i.test(lower)
  ) {
    return 'max'
  }
  return null
}

function cleanLine(value: string, maxLen = 280): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen)
}

function fallbackMessengerTab(settings?: Settings | null): WebServiceId {
  const hidden = settings?.hiddenMessengers ?? []
  for (const service of WEB_SERVICES) {
    if (!hidden.includes(service)) return service
  }
  return 'max'
}

function classifyToast(
  toast: RawWinToast,
  filterMode: SystemNotificationFilter,
  settings?: Settings | null
): StoredSystemItem | null {
  if (clearedToastIds.has(toast.id)) return null

  const appId = toast.appId.trim()
  const appName = toast.appName.trim()
  const appIdLower = appId.toLowerCase()
  const appNameLower = appName.toLowerCase()

  // Ignore Pulse Overlay's own notifications to prevent feedback loops.
  if (
    appIdLower.includes('com.myoverlaywidget.pulse') ||
    appNameLower === 'pulse overlay'
  ) {
    return null
  }

  const rawLines = toast.texts.map((line) => cleanLine(line)).filter(Boolean)
  if (rawLines.length === 0) return null

  const isBrowser = BROWSER_RE.test(`${appId} ${appName}`)
  let domainAttribution = ''
  const contentLines = [...rawLines]

  if (contentLines.length >= 2) {
    const last = contentLines[contentLines.length - 1]
    if (DOMAIN_ONLY_RE.test(last)) {
      domainAttribution = last
      contentLines.pop()
    }
  }

  let matchedMessenger: WebServiceId | null = detectMessengerFromKeyword(`${appId} ${appName}`)
  if (!matchedMessenger && domainAttribution) {
    matchedMessenger = detectMessengerFromKeyword(domainAttribution)
  }
  if (!matchedMessenger && isBrowser) {
    matchedMessenger = detectMessengerFromKeyword(contentLines[0] ?? '')
  }

  if (!matchedMessenger && filterMode !== 'all') {
    return null
  }

  const isNativeMatch = matchedMessenger !== null
  const messenger: WebServiceId = matchedMessenger ?? fallbackMessengerTab(settings)
  if (clearedByMessenger[messenger].has(toast.id)) return null

  let sender: string
  let text: string

  if (contentLines.length === 1) {
    sender = appName || domainAttribution || 'Уведомление Windows'
    text = contentLines[0]
  } else {
    sender = contentLines[0]
    text = contentLines.slice(1).join(' — ')
  }

  if (!isNativeMatch) {
    const badge = appName || domainAttribution
    if (badge && !sender.toLowerCase().startsWith(badge.toLowerCase())) {
      sender = `${badge} · ${sender}`
    }
  }

  const parsedTime = Date.parse(toast.createdAt)
  const receivedAt = Number.isFinite(parsedTime)
    ? new Date(parsedTime).toISOString()
    : new Date().toISOString()

  return {
    id: `win-toast-${toast.id}`,
    toastId: toast.id,
    messenger,
    appName: appName || appId || 'Windows',
    appId,
    sender: cleanLine(sender, 120),
    text: cleanLine(text, 320),
    receivedAt,
    native: isNativeMatch
  }
}

export function getSystemNotificationsSnapshot(): SystemNotificationsSnapshot {
  const settings = settingsGetter?.() ?? null
  const filterMode: SystemNotificationFilter = settings?.systemNotificationFilter ?? 'messengers'
  const byId = new Map<string, SystemNotificationItem>()

  for (const stored of getSystemHistory()) {
    if (clearedToastIds.has(stored.toastId)) continue
    if (clearedByMessenger[stored.messenger].has(stored.toastId)) continue
    if (!stored.native && filterMode !== 'all') continue
    const { native: _native, ...item } = stored
    byId.set(item.id, item)
  }

  for (const toast of rawToasts.values()) {
    const mapped = classifyToast(toast, filterMode, settings)
    if (mapped) {
      const { native: _native, ...item } = mapped
      byId.set(item.id, item)
    }
  }

  const items = Array.from(byId.values())
  items.sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt))

  return {
    status: buildStatusObject(cachedAccess),
    items: items.slice(0, MAX_EMITTED_ITEMS)
  }
}

export function broadcastSystemNotificationsUpdate(): void {
  broadcastToOverlayWindows('system-notifications:update', getSystemNotificationsSnapshot())
}

function runOneShotProbe(mode: 'probe' | 'request'): Promise<SystemNotificationAccess> {
  if (process.platform !== 'win32') return Promise.resolve('unsupported')
  if (worker && cachedAccess === 'allowed' && mode === 'probe') {
    return Promise.resolve('allowed')
  }
  if (probePromise && mode === 'probe') return probePromise

  const task = new Promise<SystemNotificationAccess>((resolve) => {
    const encoded = encodePowerShellCommand(buildPowerShellScript(mode))
    let settled = false
    const finish = (access: SystemNotificationAccess): void => {
      if (settled) return
      settled = true
      cachedAccess = access
      resolve(access)
    }

    let child: ChildProcessWithoutNullStreams
    try {
      child = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
        { windowsHide: true }
      )
    } catch (error) {
      lastErrorMessage = error instanceof Error ? error.message : String(error)
      finish('unsupported')
      return
    }

    const timeout = setTimeout(() => {
      try {
        child.kill()
      } catch {
        // Ignore kill error.
      }
      finish(cachedAccess === 'allowed' ? 'allowed' : 'unsupported')
    }, 8000)

    const rl = createInterface({ input: child.stdout })
    rl.on('line', (line) => {
      const trimmed = line.trim()
      if (!trimmed.startsWith('{')) return
      try {
        const parsed = JSON.parse(trimmed) as { type?: string; access?: string; message?: string }
        if (parsed.type === 'status') {
          lastErrorMessage = null
          finish(mapAccessString(parsed.access))
        } else if (parsed.type === 'error') {
          lastErrorMessage = parsed.message ?? 'Ошибка WinRT UserNotificationListener'
        }
      } catch {
        // Ignore non-JSON lines.
      }
    })

    child.on('error', (error) => {
      clearTimeout(timeout)
      rl.close()
      lastErrorMessage = error.message
      finish('unsupported')
    })

    child.on('close', () => {
      clearTimeout(timeout)
      rl.close()
      if (!settled) {
        finish('unsupported')
      }
    })
  }).finally(() => {
    if (mode === 'probe') probePromise = null
  })

  if (mode === 'probe') probePromise = task
  return task
}

export async function getSystemNotificationStatus(
  requestAccess = false
): Promise<SystemIntegrationStatus> {
  if (process.platform !== 'win32') {
    return buildStatusObject('unsupported')
  }
  await runOneShotProbe(requestAccess ? 'request' : 'probe')
  if (desiredRunning && cachedAccess === 'allowed' && !worker) {
    spawnListenerWorker()
  }
  broadcastSystemNotificationsUpdate()
  return buildStatusObject(cachedAccess)
}

function handleWorkerJsonLine(line: string): void {
  const trimmed = line.trim()
  if (!trimmed.startsWith('{')) return
  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(trimmed) as Record<string, unknown>
  } catch {
    return
  }

  if (payload.type === 'status') {
    lastErrorMessage = null
    cachedAccess = mapAccessString(payload.access)
    broadcastSystemNotificationsUpdate()
    return
  }

  if (payload.type === 'error') {
    lastErrorMessage =
      typeof payload.message === 'string' ? payload.message : 'Ошибка слушателя уведомлений Windows'
    broadcastSystemNotificationsUpdate()
    return
  }

  if (payload.type === 'toast') {
    const id = typeof payload.id === 'number' && Number.isFinite(payload.id) ? payload.id : null
    if (id === null) return

    const texts = Array.isArray(payload.texts)
      ? payload.texts.filter((item): item is string => typeof item === 'string')
      : []

    const newToast: RawWinToast = {
      id,
      createdAt: typeof payload.createdAt === 'string' ? payload.createdAt : new Date().toISOString(),
      appId: typeof payload.appId === 'string' ? payload.appId : '',
      appName: typeof payload.appName === 'string' ? payload.appName : '',
      texts
    }
    rawToasts.set(id, newToast)

    const classified = classifyToast(newToast, 'all', settingsGetter?.() ?? null)
    if (classified) {
      pushSystemItem(classified)
    }

    if (rawToasts.size > MAX_RAW_TOASTS) {
      const oldestKey = rawToasts.keys().next().value
      if (typeof oldestKey === 'number') rawToasts.delete(oldestKey)
    }

    broadcastSystemNotificationsUpdate()
  }
}

function spawnListenerWorker(): void {
  if (process.platform !== 'win32' || worker || disposed || !desiredRunning) return

  if (restartTimer) {
    clearTimeout(restartTimer)
    restartTimer = null
  }

  const encoded = encodePowerShellCommand(buildPowerShellScript('listen'))
  let child: ChildProcessWithoutNullStreams
  try {
    child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true }
    )
  } catch (error) {
    lastErrorMessage = error instanceof Error ? error.message : String(error)
    cachedAccess = 'unsupported'
    broadcastSystemNotificationsUpdate()
    return
  }

  worker = child
  const rl = createInterface({ input: child.stdout })
  rl.on('line', handleWorkerJsonLine)

  child.on('error', (error) => {
    lastErrorMessage = error.message
  })

  child.on('close', () => {
    rl.close()
    if (worker === child) {
      worker = null
    }
    broadcastSystemNotificationsUpdate()

    if (desiredRunning && !disposed && cachedAccess !== 'denied' && cachedAccess !== 'unsupported') {
      restartTimer = setTimeout(() => {
        restartTimer = null
        spawnListenerWorker()
      }, 4000)
    }
  })

  broadcastSystemNotificationsUpdate()
}

export function configureSystemNotifications(getSettings: () => Settings): void {
  settingsGetter = getSettings
}

export async function startSystemNotifications(): Promise<SystemNotificationsSnapshot> {
  if (process.platform !== 'win32') {
    return getSystemNotificationsSnapshot()
  }
  desiredRunning = true
  if (!worker) {
    await runOneShotProbe('request')
    if (cachedAccess === 'allowed' && desiredRunning && !disposed) {
      spawnListenerWorker()
    }
  }
  return getSystemNotificationsSnapshot()
}

export function stopSystemNotifications(): void {
  desiredRunning = false
  if (restartTimer) {
    clearTimeout(restartTimer)
    restartTimer = null
  }
  if (worker) {
    const active = worker
    worker = null
    try {
      active.kill()
    } catch {
      // Ignore child termination errors.
    }
  }
  broadcastSystemNotificationsUpdate()
}

export function clearSystemNotifications(messenger?: WebServiceId): void {
  clearSystemHistory(messenger)
  if (!messenger) {
    for (const id of rawToasts.keys()) {
      clearedToastIds.add(id)
    }
    rawToasts.clear()
  } else {
    const settings = settingsGetter?.() ?? null
    const filterMode: SystemNotificationFilter = settings?.systemNotificationFilter ?? 'messengers'
    for (const toast of rawToasts.values()) {
      const mapped = classifyToast(toast, filterMode, settings)
      if (mapped && mapped.messenger === messenger) {
        clearedByMessenger[messenger].add(toast.id)
      }
    }
  }
  broadcastSystemNotificationsUpdate()
}

export async function openWindowsNotificationSettings(): Promise<void> {
  if (process.platform !== 'win32') return
  try {
    await shell.openExternal('ms-settings:privacy-notifications')
  } catch {
    await shell.openExternal('ms-settings:notifications')
  }
}

export function disposeSystemNotifications(): void {
  disposed = true
  stopSystemNotifications()
}
