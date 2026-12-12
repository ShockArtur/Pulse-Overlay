import { app } from 'electron'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { WEB_SERVICES } from '../shared/types'
import type { SystemNotificationItem, WebMessage, WebServiceId } from '../shared/types'

/** How many recent messages are kept on disk for every messenger service. */
export const HISTORY_LIMIT_PER_SERVICE = 20

export interface StoredSystemItem extends SystemNotificationItem {
  /** True when the toast was attributed to a messenger by app/domain (not a fallback tab). */
  native: boolean
}

interface HistoryData {
  web: Record<WebServiceId, WebMessage[]>
  system: Record<WebServiceId, StoredSystemItem[]>
}

const WRITE_DELAY_MS = 800

let data: HistoryData | null = null
let writeTimer: ReturnType<typeof setTimeout> | null = null
let dirty = false

function emptyRecord<T>(): Record<WebServiceId, T[]> {
  return Object.fromEntries(WEB_SERVICES.map((id) => [id, [] as T[]])) as Record<WebServiceId, T[]>
}

function historyPath(): string {
  return join(app.getPath('userData'), 'messages.json')
}

function str(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : ''
}

function validIso(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null
}

function isStaleNoiseWebMessage(id: string, title: string, body: string): boolean {
  if (id.includes('-unread-') && /^(?:Новое сообщение|Новых сообщений:\s*\d+)$/.test(body)) {
    return true
  }
  if (/^(?:Непрочитанные|Есть непрочитанные сообщения\s*:?\s*\d*)$/i.test(title)) {
    return true
  }
  if (/(?:подключение\.\.\.|сов из хогвартса пока нет)/i.test(body)) {
    return true
  }
  return false
}

function sanitizeWeb(raw: unknown): { items: WebMessage[]; pruned: boolean } {
  if (!Array.isArray(raw)) return { items: [], pruned: false }
  const result: WebMessage[] = []
  let pruned = false
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const entry = item as Record<string, unknown>
    const id = str(entry.id, 120)
    const receivedAt = validIso(entry.receivedAt)
    if (!id || !receivedAt) continue
    const title = str(entry.title, 240)
    const body = str(entry.body, 1200)
    if (isStaleNoiseWebMessage(id, title, body)) {
      pruned = true
      continue
    }
    result.push({
      id,
      title,
      body,
      receivedAt
    })
    if (result.length >= HISTORY_LIMIT_PER_SERVICE) break
  }
  return { items: result, pruned }
}

function sanitizeSystem(raw: unknown, messenger: WebServiceId): StoredSystemItem[] {
  if (!Array.isArray(raw)) return []
  const result: StoredSystemItem[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const entry = item as Record<string, unknown>
    const id = str(entry.id, 120)
    const receivedAt = validIso(entry.receivedAt)
    const toastId = typeof entry.toastId === 'number' && Number.isFinite(entry.toastId) ? entry.toastId : -1
    if (!id || !receivedAt) continue
    result.push({
      id,
      toastId,
      messenger,
      appName: str(entry.appName, 120),
      appId: str(entry.appId, 240),
      sender: str(entry.sender, 120),
      text: str(entry.text, 320),
      receivedAt,
      native: entry.native !== false
    })
    if (result.length >= HISTORY_LIMIT_PER_SERVICE) break
  }
  return result
}

function load(): HistoryData {
  if (data) return data
  const next: HistoryData = { web: emptyRecord(), system: emptyRecord() }
  try {
    const parsed = JSON.parse(readFileSync(historyPath(), 'utf8')) as Record<string, unknown>
    const web = parsed.web && typeof parsed.web === 'object' ? (parsed.web as Record<string, unknown>) : {}
    const system =
      parsed.system && typeof parsed.system === 'object' ? (parsed.system as Record<string, unknown>) : {}
    let migrated = false
    for (const id of WEB_SERVICES) {
      const cleaned = sanitizeWeb(web[id])
      next.web[id] = cleaned.items
      if (cleaned.pruned) migrated = true
      next.system[id] = sanitizeSystem(system[id], id)
    }
    if (migrated) {
      dirty = true
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn('[history] Не удалось прочитать messages.json:', error)
    }
  }
  data = next
  if (dirty) scheduleWrite()
  return next
}

function writeNow(): void {
  if (!data || !dirty) return
  dirty = false
  const filePath = historyPath()
  const temporaryPath = `${filePath}.${process.pid}.tmp`
  try {
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(temporaryPath, `${JSON.stringify({ version: 1, ...data })}\n`, 'utf8')
    try {
      renameSync(temporaryPath, filePath)
    } catch {
      rmSync(filePath, { force: true })
      renameSync(temporaryPath, filePath)
    }
  } catch (error) {
    console.warn('[history] Не удалось сохранить messages.json:', error)
  }
}

function scheduleWrite(): void {
  dirty = true
  if (writeTimer) return
  writeTimer = setTimeout(() => {
    writeTimer = null
    writeNow()
  }, WRITE_DELAY_MS)
}

/** Synchronously persist pending changes (used right before the app quits). */
export function flushMessageHistory(): void {
  if (writeTimer) {
    clearTimeout(writeTimer)
    writeTimer = null
  }
  writeNow()
}

export function getWebHistory(id: WebServiceId): WebMessage[] {
  return load().web[id].map((message) => ({ ...message }))
}

export function pushWebMessage(id: WebServiceId, message: WebMessage): void {
  const store = load()
  store.web[id] = [message, ...store.web[id].filter((item) => item.id !== message.id)].slice(
    0,
    HISTORY_LIMIT_PER_SERVICE
  )
  scheduleWrite()
}

export function clearWebHistory(id: WebServiceId): void {
  const store = load()
  if (store.web[id].length === 0) return
  store.web[id] = []
  scheduleWrite()
}

export function getSystemHistory(): StoredSystemItem[] {
  const store = load()
  return WEB_SERVICES.flatMap((id) => store.system[id].map((item) => ({ ...item })))
}

export function pushSystemItem(item: StoredSystemItem): void {
  const store = load()
  const list = store.system[item.messenger]
  if (list.some((existing) => existing.id === item.id && existing.text === item.text)) return
  store.system[item.messenger] = [item, ...list.filter((existing) => existing.id !== item.id)]
    .sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt))
    .slice(0, HISTORY_LIMIT_PER_SERVICE)
  scheduleWrite()
}

export function clearSystemHistory(messenger?: WebServiceId): void {
  const store = load()
  if (messenger) {
    if (store.system[messenger].length === 0) return
    store.system[messenger] = []
  } else {
    store.system = emptyRecord()
  }
  scheduleWrite()
}
