import { app } from 'electron'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import {
  ACCENT_THEMES,
  BACKDROP_MATERIALS,
  CORNERS,
  MESSENGER_SOURCES,
  MESSENGER_VIEWS,
  NEWS_PRIORITIES,
  SYSTEM_NOTIFICATION_FILTERS,
  THEME_MODES,
  WEB_SERVICES,
  WIDGET_SECTIONS,
  ZODIAC_SIGNS
} from '../shared/types'
import type {
  AccentTheme,
  BackdropMaterial,
  Corner,
  DetachedWindowConfig,
  MessengerSource,
  MessengerView,
  NewsGroup,
  NewsPriority,
  Settings,
  SystemNotificationFilter,
  ThemeMode,
  WebServiceId,
  WidgetSection,
  WindowBounds,
  ZodiacSign
} from '../shared/types'
import {
  createDefaultSettings,
  DEFAULT_MESSENGER_FEED_LIMIT,
  DEFAULT_MESSENGER_LIMIT,
  DEFAULT_MESSENGER_TAB_LIMIT,
  DEFAULT_NEWS_REFRESH_SEC,
  MAX_MESSENGER_LIMIT,
  MAX_NEWS_LIMIT,
  MAX_UI_SCALE,
  MAX_WINDOW_HEIGHT,
  MAX_WINDOW_WIDTH,
  MIN_DETACHED_HEIGHT,
  MIN_DETACHED_WIDTH,
  MIN_MESSENGER_LIMIT,
  MIN_NEWS_LIMIT,
  MIN_UI_SCALE,
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  NEWS_REFRESH_OPTIONS_SEC,
  WINDOW_WIDTH
} from '../shared/defaults'
import { normalizeDndSettings } from './dnd'
import { normalizeTrafficLocation } from './traffic'
import { normalizeWeatherLocation } from './weather'

const MAX_FEED_LENGTH = 2048

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return (url.protocol === 'https:' || url.protocol === 'http:') && value.length <= MAX_FEED_LENGTH
  } catch {
    return false
  }
}

export function normalizeFeedList(input: unknown, fallback: string[]): string[] {
  if (!Array.isArray(input)) return [...fallback]
  const unique = new Set<string>()
  for (const value of input) {
    if (typeof value !== 'string') continue
    const url = value.trim()
    if (!isHttpUrl(url)) continue
    unique.add(url)
  }
  return unique.size > 0 ? [...unique] : [...fallback]
}

function isOneOf<T extends readonly string[]>(values: T, value: unknown): value is T[number] {
  return typeof value === 'string' && (values as readonly string[]).includes(value)
}

function normalizeWindowPosition(
  value: unknown,
  fallback: Settings['windowPosition']
): Settings['windowPosition'] {
  if (value === null) return null
  if (!value || typeof value !== 'object') return fallback ?? null
  const candidate = value as Record<string, unknown>
  if (
    typeof candidate.x === 'number' &&
    typeof candidate.y === 'number' &&
    Number.isFinite(candidate.x) &&
    Number.isFinite(candidate.y)
  ) {
    return { x: Math.round(candidate.x), y: Math.round(candidate.y) }
  }
  return fallback ?? null
}

function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)))
}

function normalizeUiScale(
  hasKey: boolean,
  value: unknown,
  fallback?: number | null
): number | null {
  if (value === null) return null
  if (typeof value === 'number' && Number.isFinite(value)) {
    const clamped = Math.min(MAX_UI_SCALE, Math.max(MIN_UI_SCALE, value))
    return Math.round(clamped * 20) / 20
  }
  if (hasKey && value === undefined) return fallback ?? null
  return typeof fallback === 'number' && Number.isFinite(fallback)
    ? Math.round(Math.min(MAX_UI_SCALE, Math.max(MIN_UI_SCALE, fallback)) * 20) / 20
    : null
}

function normalizeWindowWidth(value: unknown, fallback?: number): number {
  const base = typeof fallback === 'number' && Number.isFinite(fallback) ? fallback : WINDOW_WIDTH
  if (typeof value === 'number' && Number.isFinite(value)) {
    return clampInt(value, MIN_WINDOW_WIDTH, MAX_WINDOW_WIDTH)
  }
  return clampInt(base, MIN_WINDOW_WIDTH, MAX_WINDOW_WIDTH)
}

function normalizeWindowHeight(
  hasKey: boolean,
  value: unknown,
  fallback?: number | null
): number | null {
  if (!hasKey) {
    return typeof fallback === 'number' && Number.isFinite(fallback)
      ? clampInt(fallback, MIN_WINDOW_HEIGHT, MAX_WINDOW_HEIGHT)
      : null
  }
  if (value === null) return null
  if (typeof value === 'number' && Number.isFinite(value)) {
    return clampInt(value, MIN_WINDOW_HEIGHT, MAX_WINDOW_HEIGHT)
  }
  return typeof fallback === 'number' && Number.isFinite(fallback)
    ? clampInt(fallback, MIN_WINDOW_HEIGHT, MAX_WINDOW_HEIGHT)
    : null
}

function normalizeDetachedBounds(value: unknown): WindowBounds | null {
  if (value === null || !value || typeof value !== 'object') return null
  const candidate = value as Record<string, unknown>
  if (
    typeof candidate.x === 'number' &&
    typeof candidate.y === 'number' &&
    typeof candidate.width === 'number' &&
    typeof candidate.height === 'number' &&
    Number.isFinite(candidate.x) &&
    Number.isFinite(candidate.y) &&
    Number.isFinite(candidate.width) &&
    Number.isFinite(candidate.height)
  ) {
    return {
      x: Math.round(candidate.x),
      y: Math.round(candidate.y),
      width: clampInt(candidate.width, MIN_DETACHED_WIDTH, MAX_WINDOW_WIDTH),
      height: clampInt(candidate.height, MIN_DETACHED_HEIGHT, MAX_WINDOW_HEIGHT)
    }
  }
  return null
}

function normalizeDetachedWindows(
  hasKey: boolean,
  input: unknown,
  fallback?: Settings['detachedWindows']
): NonNullable<Settings['detachedWindows']> {
  const source = hasKey
    ? input && typeof input === 'object' && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {}
    : (fallback ?? {})

  const result: Partial<Record<WidgetSection, DetachedWindowConfig>> = {}
  for (const section of WIDGET_SECTIONS) {
    const raw = (source as Record<string, unknown>)[section]
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
    const item = raw as Record<string, unknown>
    const detached = typeof item.detached === 'boolean' ? item.detached : false
    const bounds = normalizeDetachedBounds(item.bounds)
    const manualHeight = typeof item.manualHeight === 'boolean' ? item.manualHeight : false
    if (detached || bounds) {
      result[section] = {
        detached,
        bounds,
        manualHeight
      }
    }
  }
  return result
}

function normalizeNewsGroups(input: unknown, fallback?: NewsGroup[]): NewsGroup[] {
  if (!Array.isArray(input)) return fallback ? fallback.map((g) => ({ ...g, feeds: [...g.feeds] })) : []
  const result: NewsGroup[] = []
  const seenIds = new Set<string>()
  for (const raw of input) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
    const obj = raw as Record<string, unknown>
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 64) : ''
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 80) : ''
    if (!id || !name || seenIds.has(id)) continue
    seenIds.add(id)
    const rawFeeds = Array.isArray(obj.feeds) ? obj.feeds : []
    const feeds = [
      ...new Set(
        rawFeeds
          .filter((value): value is string => typeof value === 'string')
          .map((value) => value.trim())
          .filter((value) => isHttpUrl(value))
      )
    ]
    result.push({ id, name, feeds })
  }
  return result
}

function normalizeFeedPriorities(
  input: unknown,
  feeds: string[],
  fallback?: Record<string, NewsPriority>
): Record<string, NewsPriority> {
  const source =
    input && typeof input === 'object' && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : fallback ?? {}
  const result: Record<string, NewsPriority> = {}
  for (const feed of feeds) {
    const value = source[feed]
    if (isOneOf(NEWS_PRIORITIES, value) && value !== 'normal') {
      result[feed] = value as NewsPriority
    }
  }
  return result
}

export function normalizeSettings(input: unknown, base: Settings): Settings {
  const candidate = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  const rawOpacity = typeof candidate.opacity === 'number' ? candidate.opacity : base.opacity
  const opacity = Math.min(1, Math.max(0.55, Number.isFinite(rawOpacity) ? rawOpacity : base.opacity))

  const clampMessengerLimit = (raw: unknown, fallback: number): number => {
    const val = typeof raw === 'number' ? raw : fallback
    return Math.min(
      MAX_MESSENGER_LIMIT,
      Math.max(MIN_MESSENGER_LIMIT, Math.round(Number.isFinite(val) ? val : fallback))
    )
  }
  const messengerLimit = clampMessengerLimit(
    candidate.messengerLimit,
    base.messengerLimit ?? DEFAULT_MESSENGER_LIMIT
  )
  const messengerTabLimit = clampMessengerLimit(
    candidate.messengerTabLimit,
    base.messengerTabLimit ?? DEFAULT_MESSENGER_TAB_LIMIT
  )
  const messengerFeedLimit = clampMessengerLimit(
    candidate.messengerFeedLimit,
    base.messengerFeedLimit ?? DEFAULT_MESSENGER_FEED_LIMIT
  )
  const rawNewsLimit = typeof candidate.newsLimit === 'number' ? candidate.newsLimit : base.newsLimit
  const newsLimit = Math.min(
    MAX_NEWS_LIMIT,
    Math.max(MIN_NEWS_LIMIT, Math.round(Number.isFinite(rawNewsLimit) ? rawNewsLimit : base.newsLimit))
  )

  const minRefresh = NEWS_REFRESH_OPTIONS_SEC[0]
  const maxRefresh = NEWS_REFRESH_OPTIONS_SEC[NEWS_REFRESH_OPTIONS_SEC.length - 1]
  const rawRefresh =
    typeof candidate.newsRefreshSec === 'number' ? candidate.newsRefreshSec : base.newsRefreshSec
  const newsRefreshSec = Math.min(
    maxRefresh,
    Math.max(
      minRefresh,
      Math.round(Number.isFinite(rawRefresh) ? rawRefresh : DEFAULT_NEWS_REFRESH_SEC)
    )
  )

  const nextFeeds = normalizeFeedList(candidate.rssFeeds, base.rssFeeds)
  const nextGroups = normalizeNewsGroups(candidate.newsGroups, base.newsGroups)
  const rawActiveGroup =
    'activeNewsGroupId' in candidate ? candidate.activeNewsGroupId : base.activeNewsGroupId
  const activeNewsGroupId =
    typeof rawActiveGroup === 'string' && nextGroups.some((g) => g.id === rawActiveGroup)
      ? rawActiveGroup
      : null

  return {
    rssFeeds: nextFeeds,
    newsGroups: nextGroups,
    activeNewsGroupId,
    newsFeedPriorities: normalizeFeedPriorities(
      candidate.newsFeedPriorities,
      nextFeeds,
      base.newsFeedPriorities
    ),
    newsLimit,
    newsRefreshSec,
    zodiacSign: isOneOf(ZODIAC_SIGNS, candidate.zodiacSign)
      ? (candidate.zodiacSign as ZodiacSign)
      : base.zodiacSign,
    opacity: Math.round(opacity * 100) / 100,
    uiScale: normalizeUiScale('uiScale' in candidate, candidate.uiScale, base.uiScale),
    accentTheme: isOneOf(ACCENT_THEMES, candidate.accentTheme)
      ? (candidate.accentTheme as AccentTheme)
      : base.accentTheme,
    themeMode: isOneOf(THEME_MODES, candidate.themeMode)
      ? (candidate.themeMode as ThemeMode)
      : (base.themeMode ?? 'system'),
    backdropMaterial: isOneOf(BACKDROP_MATERIALS, candidate.backdropMaterial)
      ? (candidate.backdropMaterial as BackdropMaterial)
      : (base.backdropMaterial ?? 'solid'),
    alwaysOnTop:
      typeof candidate.alwaysOnTop === 'boolean' ? candidate.alwaysOnTop : base.alwaysOnTop,
    corner: isOneOf(CORNERS, candidate.corner) ? (candidate.corner as Corner) : base.corner,
    windowPosition: normalizeWindowPosition(candidate.windowPosition, base.windowPosition),
    windowWidth: normalizeWindowWidth(candidate.windowWidth, base.windowWidth),
    windowHeight: normalizeWindowHeight(
      'windowHeight' in candidate,
      candidate.windowHeight,
      base.windowHeight
    ),
    detachedWindows: normalizeDetachedWindows(
      'detachedWindows' in candidate,
      candidate.detachedWindows,
      base.detachedWindows
    ),
    messengerSource: isOneOf(MESSENGER_SOURCES, candidate.messengerSource)
      ? (candidate.messengerSource as MessengerSource)
      : base.messengerSource,
    systemNotificationFilter: isOneOf(
      SYSTEM_NOTIFICATION_FILTERS,
      candidate.systemNotificationFilter
    )
      ? (candidate.systemNotificationFilter as SystemNotificationFilter)
      : (base.systemNotificationFilter ?? 'messengers'),
    messengerView: isOneOf(MESSENGER_VIEWS, candidate.messengerView)
      ? (candidate.messengerView as MessengerView)
      : base.messengerView,
    messengerLimit,
    messengerTabLimit,
    messengerFeedLimit,
    hiddenMessengers: Array.isArray(candidate.hiddenMessengers)
      ? [
          ...new Set(
            candidate.hiddenMessengers.filter((value): value is WebServiceId =>
              isOneOf(WEB_SERVICES, value)
            )
          )
        ]
      : [...base.hiddenMessengers],
    enabledWebSessions: Array.isArray(candidate.enabledWebSessions)
      ? [
          ...new Set(
            candidate.enabledWebSessions.filter((value): value is WebServiceId =>
              isOneOf(WEB_SERVICES, value)
            )
          )
        ]
      : [...base.enabledWebSessions],
    hiddenSections: Array.isArray(candidate.hiddenSections)
      ? [
          ...new Set(
            candidate.hiddenSections.filter((value): value is WidgetSection =>
              isOneOf(WIDGET_SECTIONS, value)
            )
          )
        ]
      : [...base.hiddenSections],
    sectionOrder: (() => {
      const input = Array.isArray(candidate.sectionOrder) ? candidate.sectionOrder : []
      const order = [
        ...new Set(
          input.filter((value): value is WidgetSection => isOneOf(WIDGET_SECTIONS, value))
        )
      ]
      for (const section of WIDGET_SECTIONS) {
        if (!order.includes(section)) order.push(section)
      }
      return order
    })(),
    weatherLocation: normalizeWeatherLocation(candidate.weatherLocation, base.weatherLocation),
    trafficLocation: normalizeTrafficLocation(candidate.trafficLocation, base.trafficLocation),
    dnd: normalizeDndSettings(candidate.dnd, base.dnd),
    onboardingCompleted:
      'onboardingCompleted' in candidate
        ? Boolean(candidate.onboardingCompleted)
        : candidate.seenAppVersion
          ? true
          : (base.onboardingCompleted ?? false),
    seenAppVersion:
      candidate.seenAppVersion === null
        ? null
        : typeof candidate.seenAppVersion === 'string' && candidate.seenAppVersion.trim().length > 0
          ? candidate.seenAppVersion.trim().slice(0, 40)
          : (base.seenAppVersion ?? null)
  }
}

export class SettingsStore {
  private readonly filePath: string
  private settings: Settings = createDefaultSettings()
  private writeQueue: Promise<unknown> = Promise.resolve()

  constructor() {
    this.filePath = join(app.getPath('userData'), 'settings.json')
  }

  getPath(): string {
    return this.filePath
  }

  get(): Settings {
    return structuredClone(this.settings)
  }

  async load(): Promise<Settings> {
    try {
      const raw = await readFile(this.filePath, 'utf8')
      this.settings = normalizeSettings(JSON.parse(raw), createDefaultSettings())
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code !== 'ENOENT') {
        console.warn('[settings] Не удалось прочитать settings.json, использую значения по умолчанию:', error)
      }
    }
    return this.get()
  }

  save(patch: unknown): Promise<Settings> {
    const task = this.writeQueue.then(async () => {
      const next = normalizeSettings(patch, this.settings)
      await this.write(next)
      this.settings = next
      return this.get()
    })
    this.writeQueue = task.catch(() => undefined)
    return task
  }

  reset(): Promise<Settings> {
    const task = this.writeQueue.then(async () => {
      const next = createDefaultSettings()
      await this.write(next)
      this.settings = next
      return this.get()
    })
    this.writeQueue = task.catch(() => undefined)
    return task
  }

  private async write(settings: Settings): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true })
    const temporaryPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`
    await writeFile(temporaryPath, `${JSON.stringify(settings, null, 2)}\n`, 'utf8')
    try {
      await rename(temporaryPath, this.filePath)
    } catch {
      await rm(this.filePath, { force: true })
      await rename(temporaryPath, this.filePath)
    }
  }
}
