import { useEffect, useState } from 'react'
import type { CSSProperties, JSX } from 'react'
import {
  Check,
  CornerDownLeft,
  Download,
  ExternalLink,
  FolderPlus,
  Loader2,
  MapPin,
  Maximize2,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  X
} from 'lucide-react'
import type {
  AccentTheme,
  Corner,
  MessengerSource,
  NewsGroup,
  NewsPriority,
  NotificationCapabilities,
  Settings,
  UpdateInfo,
  WeatherCity,
  WebServiceId,
  WidgetSection
} from '../../../shared/types'
import {
  ACCENT_THEMES,
  CORNERS,
  WEB_SERVICES,
  WIDGET_SECTIONS,
  ZODIAC_SIGNS
} from '../../../shared/types'
import {
  ACCENT_THEME_META,
  CORNER_LABELS,
  DEFAULT_DND_SETTINGS,
  DEFAULT_MESSENGER_LIMIT,
  DEFAULT_NEWS_LIMIT,
  DEFAULT_NEWS_REFRESH_SEC,
  DEFAULT_TRAFFIC_LOCATION,
  DEFAULT_WEATHER_LOCATION,
  HOTKEY,
  MAX_MESSENGER_LIMIT,
  MAX_NEWS_LIMIT,
  MAX_WINDOW_HEIGHT,
  MAX_WINDOW_WIDTH,
  MIN_MESSENGER_LIMIT,
  MIN_NEWS_LIMIT,
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  NEWS_REFRESH_OPTIONS_SEC,
  SECTION_LABELS,
  WEB_SERVICE_META,
  WINDOW_HEIGHT,
  WINDOW_WIDTH,
  ZODIAC_META
} from '../../../shared/defaults'
import { formatHotkey, formatIpcError, formatRefreshInterval } from '../utils/format'
import { WebConnections } from './WebConnections'

interface SettingsModalProps {
  settings: Settings
  onPreviewAccent?: (accent: AccentTheme | null) => void
  onOpenOnboarding?: () => void
  onClose: () => void
  onSaved: (settings: Settings) => void
}

type SettingsTab = 'general' | 'messengers' | 'content'

const SETTINGS_TABS: Array<{ id: SettingsTab; label: string }> = [
  { id: 'general', label: 'Общие' },
  { id: 'messengers', label: 'Мессенджеры' },
  { id: 'content', label: 'Контент' }
]

const SOURCE_OPTIONS: Array<{ value: MessengerSource; title: string; hint: string }> = [
  { value: 'demo', title: 'Демо-данные', hint: 'Мок-сообщения, работают сразу' },
  { value: 'web', title: 'Web-сессии', hint: 'MAX, Telegram, VK, WhatsApp — вход в окне' },
  {
    value: 'system',
    title: 'Система (Windows)',
    hint: 'Telegram, WhatsApp, VK, MAX и браузеры (WinRT)'
  },
  { value: 'matrix', title: 'Matrix / mautrix', hint: 'Единый API мостов или GramJS' }
]

function parseFeeds(value: string): { feeds: string[]; error: string | null } {
  const candidates = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const feeds: string[] = []
  const invalid: string[] = []

  for (const candidate of candidates) {
    try {
      const url = new URL(candidate)
      if ((url.protocol !== 'https:' && url.protocol !== 'http:') || candidate.length > 2048) {
        invalid.push(candidate)
      } else if (!feeds.includes(candidate)) {
        feeds.push(candidate)
      }
    } catch {
      invalid.push(candidate)
    }
  }

  if (invalid.length > 0) return { feeds, error: `Некорректный URL: ${invalid[0]}` }
  if (feeds.length === 0) return { feeds, error: 'Добавьте хотя бы одну RSS-ленту' }
  return { feeds, error: null }
}

function integrationLabel(
  value: NotificationCapabilities['system'] | NotificationCapabilities['matrix'] | undefined
): { text: string; className: string } {
  if (!value) return { text: 'проверка…', className: 'text-slate-500' }
  if (value.available) return { text: 'готов', className: 'text-emerald-300' }
  if ('access' in value && value.access === 'denied') {
    return { text: 'запрещён в ОС', className: 'text-amber-300' }
  }
  if (value.configured) return { text: 'настроен, не подключён', className: 'text-amber-300' }
  return { text: 'не настроен', className: 'text-slate-500' }
}

export function SettingsModal({
  settings,
  onPreviewAccent,
  onOpenOnboarding,
  onClose,
  onSaved
}: SettingsModalProps): JSX.Element {
  const [tab, setTab] = useState<SettingsTab>('general')
  const [draft, setDraft] = useState<Settings>(settings)
  const [feedsText, setFeedsText] = useState(settings.rssFeeds.join('\n'))
  const [capabilities, setCapabilities] = useState<NotificationCapabilities | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cityQuery, setCityQuery] = useState('')
  const [cityResults, setCityResults] = useState<WeatherCity[]>([])
  const [citySearching, setCitySearching] = useState(false)
  const [cityError, setCityError] = useState<string | null>(null)
  const [newGroupName, setNewGroupName] = useState('')
  const [feedDiscoverInput, setFeedDiscoverInput] = useState('')
  const [feedDiscovering, setFeedDiscovering] = useState(false)
  const [feedDiscoverMessage, setFeedDiscoverMessage] = useState<{
    type: 'ok' | 'error'
    text: string
  } | null>(null)

  const runDiscoverFeed = (): void => {
    if (feedDiscovering || !feedDiscoverInput.trim()) return
    setFeedDiscovering(true)
    setFeedDiscoverMessage(null)
    void window.widgetApi.news
      .discover(feedDiscoverInput)
      .then((res) => {
        const existing = parseFeeds(feedsText).feeds
        if (existing.includes(res.url)) {
          setFeedDiscoverMessage({ type: 'ok', text: `Уже в списке: ${res.title}` })
        } else {
          setFeedsText((prev) => (prev.trim() ? `${prev.trim()}\n${res.url}` : res.url))
          setFeedDiscoverInput('')
          setFeedDiscoverMessage({ type: 'ok', text: `Добавлено: ${res.title}` })
        }
      })
      .catch((err: unknown) => {
        const raw = formatIpcError(err, 'Не удалось найти ленту')
        setFeedDiscoverMessage({
          type: 'error',
          text: `${raw}. Попробуйте подключить публичный Telegram-канал этого издания (@канал или https://t.me/…).`
        })
      })
      .finally(() => setFeedDiscovering(false))
  }
  const [autoLaunch, setAutoLaunch] = useState(false)
  const [autoLaunchBusy, setAutoLaunchBusy] = useState(false)
  const [appVersion, setAppVersion] = useState<string | null>(null)
  const [checkingUpdates, setCheckingUpdates] = useState(false)
  const [updateResult, setUpdateResult] = useState<UpdateInfo | null>(null)
  const [updateInstalling, setUpdateInstalling] = useState(false)
  const [updateError, setUpdateError] = useState<string | null>(null)
  const [probingSystemAccess, setProbingSystemAccess] = useState(false)

  useEffect(() => {
    setDraft((prev) => ({
      ...prev,
      windowWidth: settings.windowWidth,
      windowHeight: settings.windowHeight
    }))
  }, [settings.windowWidth, settings.windowHeight])

  useEffect(() => {
    return () => {
      void window.widgetApi.window.previewOpacity(null)
    }
  }, [])

  useEffect(() => {
    if (!confirmReset) return
    const timer = window.setTimeout(() => setConfirmReset(false), 3500)
    return () => window.clearTimeout(timer)
  }, [confirmReset])

  useEffect(() => {
    let alive = true
    window.widgetApi.integrations
      .getNotificationCapabilities()
      .then((value) => {
        if (alive) setCapabilities(value)
      })
      .catch(() => {
        if (alive) setCapabilities(null)
      })
    window.widgetApi.app
      .getAutoLaunch()
      .then((enabled) => {
        if (alive) setAutoLaunch(enabled)
      })
      .catch(() => undefined)
    window.widgetApi.app
      .getInfo()
      .then((info) => {
        if (alive) setAppVersion(info.version)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !saving) onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose, saving])

  useEffect(() => {
    const query = cityQuery.trim()
    if (query.length < 2) {
      setCityResults([])
      setCitySearching(false)
      setCityError(null)
      return
    }

    let alive = true
    setCitySearching(true)
    setCityError(null)
    const timer = window.setTimeout(() => {
      window.widgetApi.weather
        .searchCities(query)
        .then((results) => {
          if (!alive) return
          setCityResults(results)
          setCitySearching(false)
        })
        .catch((searchError: unknown) => {
          if (!alive) return
          setCityResults([])
          setCitySearching(false)
          setCityError(formatIpcError(searchError, 'Не удалось найти город'))
        })
    }, 300)

    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [cityQuery])

  const selectedCapability =
    draft.messengerSource === 'system'
      ? capabilities?.system
      : draft.messengerSource === 'matrix'
        ? capabilities?.matrix
        : undefined
  const selectedStatus = integrationLabel(selectedCapability)
  const feedCount = feedsText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean).length
  const opacityProgress = `${((draft.opacity - 0.55) / 0.45) * 100}%`
  const draftWidth = draft.windowWidth ?? WINDOW_WIDTH
  const widthProgress = `${((draftWidth - MIN_WINDOW_WIDTH) / (MAX_WINDOW_WIDTH - MIN_WINDOW_WIDTH)) * 100}%`
  const draftHeight = draft.windowHeight ?? null
  const effectiveHeight = draftHeight ?? WINDOW_HEIGHT
  const heightProgress = `${((effectiveHeight - MIN_WINDOW_HEIGHT) / (MAX_WINDOW_HEIGHT - MIN_WINDOW_HEIGHT)) * 100}%`
  const newsLimit = draft.newsLimit ?? DEFAULT_NEWS_LIMIT
  const newsLimitProgress = `${((newsLimit - MIN_NEWS_LIMIT) / (MAX_NEWS_LIMIT - MIN_NEWS_LIMIT)) * 100}%`
  const messengerLimit = draft.messengerLimit ?? DEFAULT_MESSENGER_LIMIT
  const messengerLimitProgress = `${((messengerLimit - MIN_MESSENGER_LIMIT) / (MAX_MESSENGER_LIMIT - MIN_MESSENGER_LIMIT)) * 100}%`
  const newsRefreshSec = draft.newsRefreshSec ?? DEFAULT_NEWS_REFRESH_SEC
  const newsRefreshIndex = NEWS_REFRESH_OPTIONS_SEC.reduce((bestIdx, value, idx) =>
    Math.abs(value - newsRefreshSec) < Math.abs(NEWS_REFRESH_OPTIONS_SEC[bestIdx] - newsRefreshSec)
      ? idx
      : bestIdx,
    0
  )
  const newsRefreshProgress = `${(newsRefreshIndex / (NEWS_REFRESH_OPTIONS_SEC.length - 1)) * 100}%`
  const hiddenMessengers = draft.hiddenMessengers ?? []
  const hiddenSections = draft.hiddenSections ?? []
  const weatherLocation = draft.weatherLocation ?? DEFAULT_WEATHER_LOCATION
  const trafficLocation = draft.trafficLocation ?? DEFAULT_TRAFFIC_LOCATION
  const dnd = draft.dnd ?? DEFAULT_DND_SETTINGS
  const newsGroups = draft.newsGroups ?? []

  const toggleSection = (section: WidgetSection): void => {
    const willHide = !hiddenSections.includes(section)
    const prevDetached = draft.detachedWindows?.[section]
    const currentOrder = draft.sectionOrder ?? [...WIDGET_SECTIONS]
    const nextOrder = willHide
      ? currentOrder
      : [...currentOrder.filter((value) => value !== section), section]
    setDraft({
      ...draft,
      hiddenSections: willHide
        ? [...hiddenSections, section]
        : hiddenSections.filter((value) => value !== section),
      sectionOrder: nextOrder,
      detachedWindows:
        willHide && prevDetached?.detached
          ? {
              ...(draft.detachedWindows ?? {}),
              [section]: { ...prevDetached, detached: false }
            }
          : draft.detachedWindows
    })
  }

  const toggleDetachSection = (section: WidgetSection): void => {
    const prev = draft.detachedWindows?.[section]
    const nextDetached = !prev?.detached
    setDraft({
      ...draft,
      hiddenSections: nextDetached
        ? hiddenSections.filter((value) => value !== section)
        : hiddenSections,
      detachedWindows: {
        ...(draft.detachedWindows ?? {}),
        [section]: {
          detached: nextDetached,
          bounds: prev?.bounds ?? null,
          manualHeight: prev?.manualHeight ?? false
        }
      }
    })
  }

  const toggleMessenger = (id: WebServiceId): void => {
    setDraft({
      ...draft,
      hiddenMessengers: hiddenMessengers.includes(id)
        ? hiddenMessengers.filter((value) => value !== id)
        : [...hiddenMessengers, id]
    })
  }

  const toggleAutoLaunch = async (): Promise<void> => {
    if (autoLaunchBusy) return
    setAutoLaunchBusy(true)
    try {
      const next = await window.widgetApi.app.setAutoLaunch(!autoLaunch)
      setAutoLaunch(next)
    } catch (toggleError) {
      setError(formatIpcError(toggleError, 'Не удалось изменить автозапуск'))
    } finally {
      setAutoLaunchBusy(false)
    }
  }

  const checkSystemAccess = async (): Promise<void> => {
    if (probingSystemAccess) return
    setProbingSystemAccess(true)
    try {
      const next = await window.widgetApi.integrations.requestSystemNotificationAccess()
      setCapabilities(next)
    } catch (probeError) {
      setError(formatIpcError(probeError, 'Не удалось проверить доступ к уведомлениям Windows'))
    } finally {
      setProbingSystemAccess(false)
    }
  }

  const openSystemPrivacySettings = (): void => {
    void window.widgetApi.integrations.openSystemNotificationSettings()
  }

  const checkUpdates = async (): Promise<void> => {
    if (checkingUpdates) return
    setCheckingUpdates(true)
    setUpdateError(null)
    try {
      const info = await window.widgetApi.app.checkUpdates()
      setUpdateResult(info)
    } catch (checkError) {
      setUpdateError(formatIpcError(checkError, 'Не удалось проверить обновления'))
    } finally {
      setCheckingUpdates(false)
    }
  }

  const LATEST_PORTABLE_ZIP_URL =
    'https://github.com/ShockArtur/Pulse-Overlay/releases/latest/download/Pulse-Overlay-portable.zip'

  const runUpdate = async (force = false): Promise<void> => {
    if (updateInstalling) return
    const targetUrl = force
      ? (updateResult?.downloadUrl ?? LATEST_PORTABLE_ZIP_URL)
      : updateResult?.downloadUrl
    if (!targetUrl) {
      if (updateResult?.releaseUrl) {
        void window.widgetApi.app.openExternal(updateResult.releaseUrl)
      }
      return
    }
    setUpdateInstalling(true)
    setUpdateError(null)
    try {
      await window.widgetApi.app.installUpdate(targetUrl)
    } catch (installError) {
      setUpdateInstalling(false)
      setUpdateError(formatIpcError(installError, 'Не удалось установить обновление'))
    }
  }

  const save = async (): Promise<void> => {
    const parsed = parseFeeds(feedsText)
    if (parsed.error) {
      setTab('content')
      setError(parsed.error)
      return
    }
    setSaving(true)
    setError(null)
    try {
      const sectionsVisibilityChanged =
        JSON.stringify(draft.hiddenSections ?? []) !== JSON.stringify(settings.hiddenSections ?? []) ||
        JSON.stringify(draft.detachedWindows ?? {}) !== JSON.stringify(settings.detachedWindows ?? {})
      const resolvedWindowHeight =
        sectionsVisibilityChanged && draft.windowHeight === settings.windowHeight
          ? null
          : (draft.windowHeight ?? null)
      const saved = await window.widgetApi.settings.save({
        rssFeeds: parsed.feeds,
        newsGroups: draft.newsGroups ?? [],
        activeNewsGroupId: draft.activeNewsGroupId ?? null,
        newsFeedPriorities: draft.newsFeedPriorities,
        newsLimit: draft.newsLimit,
        newsRefreshSec: draft.newsRefreshSec,
        zodiacSign: draft.zodiacSign,
        opacity: draft.opacity,
        accentTheme: draft.accentTheme,
        alwaysOnTop: draft.alwaysOnTop,
        corner: draft.corner,
        windowWidth: draft.windowWidth ?? WINDOW_WIDTH,
        windowHeight: resolvedWindowHeight,
        detachedWindows: draft.detachedWindows,
        messengerSource: draft.messengerSource,
        systemNotificationFilter: draft.systemNotificationFilter ?? 'messengers',
        messengerView: draft.messengerView,
        messengerLimit: draft.messengerLimit ?? DEFAULT_MESSENGER_LIMIT,
        hiddenMessengers: draft.hiddenMessengers,
        hiddenSections: draft.hiddenSections,
        sectionOrder: draft.sectionOrder,
        weatherLocation: draft.weatherLocation,
        trafficLocation: draft.trafficLocation,
        dnd: draft.dnd
      })
      setSaving(false)
      onSaved(saved)
      onClose()
    } catch (saveError) {
      setSaving(false)
      setError(saveError instanceof Error ? saveError.message : 'Не удалось сохранить настройки')
    }
  }

  const reset = async (): Promise<void> => {
    if (!confirmReset) {
      setConfirmReset(true)
      return
    }
    setConfirmReset(false)
    setSaving(true)
    setError(null)
    try {
      const next = await window.widgetApi.settings.reset()
      setSaving(false)
      onSaved(next)
      onClose()
    } catch (resetError) {
      setSaving(false)
      setError(resetError instanceof Error ? resetError.message : 'Не удалось сбросить настройки')
    }
  }

  return (
    <div
      className="animate-fade-in absolute inset-0 z-[90] flex items-center justify-center bg-[#04070d]/70 p-2.5 backdrop-blur-[6px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="settings-panel animate-rise-in flex max-h-full w-full flex-col overflow-hidden rounded-2xl border border-white/12 shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
      >
        <div className="shrink-0 border-b border-white/[0.08] px-4 pb-2.5 pt-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 id="settings-title" className="text-[14px] font-semibold text-white">
                Настройки
              </h2>
              <p className="mt-0.5 text-[9.5px] text-slate-400">
                Ваши настройки только для Вас
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="flex size-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/[0.07] hover:text-white disabled:opacity-40"
              aria-label="Закрыть настройки"
            >
              <X size={16} />
            </button>
          </div>
          <div
            role="tablist"
            aria-label="Разделы настроек"
            className="mt-2.5 flex gap-1 rounded-xl border border-white/[0.06] bg-black/25 p-1"
          >
            {SETTINGS_TABS.map((item) => {
              const selected = tab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setTab(item.id)}
                  className={`flex-1 rounded-lg py-1.5 text-[10px] font-medium transition ${
                    selected
                      ? 'bg-cyan-300/15 text-cyan-100 shadow-[inset_0_0_0_1px_rgba(103,232,249,0.28)]'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="widget-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3.5">
          {tab === 'content' ? (
            <section>
            <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-500">
              Гороскоп
            </h3>
            <label className="block text-[10px] text-slate-400" htmlFor="zodiac-select">
              Знак зодиака
            </label>
            <div className="relative mt-1.5">
              <select
                id="zodiac-select"
                value={draft.zodiacSign}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    zodiacSign: event.target.value as Settings['zodiacSign']
                  })
                }
                className="w-full appearance-none rounded-xl border border-white/10 bg-black/25 py-2 pl-3 pr-9 text-[11.5px] text-slate-200 outline-none transition focus:border-cyan-300/30 focus:ring-2 focus:ring-cyan-300/10"
              >
                {ZODIAC_SIGNS.map((sign) => (
                  <option key={sign} value={sign}>
                    {ZODIAC_META[sign].label} · {ZODIAC_META[sign].dates}
                  </option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[9px] text-slate-500">
                ▾
              </span>
            </div>
          </section>
          ) : null}

          {tab === 'general' ? (
          <>
          <section>
            <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-500">
              Внешний вид и позиция
            </h3>
            <div
              className="glass-inset rounded-xl px-3 py-2.5"
              onMouseLeave={() => {
                void window.widgetApi.window.previewOpacity(null)
              }}
            >
              <div className="flex items-center justify-between">
                <label htmlFor="opacity-range" className="text-[10px] text-slate-400">
                  Прозрачность окна
                </label>
                <span className="font-mono text-[10px] tabular-nums text-cyan-200/80">
                  {Math.round(draft.opacity * 100)}%
                </span>
              </div>
              <input
                id="opacity-range"
                type="range"
                min={55}
                max={100}
                step={1}
                value={Math.round(draft.opacity * 100)}
                onChange={(event) => {
                  const next = Number(event.target.value) / 100
                  setDraft({ ...draft, opacity: next })
                  void window.widgetApi.window.previewOpacity(next)
                }}
                className="mt-2.5 w-full"
                style={{ '--range-progress': opacityProgress } as CSSProperties}
              />
              <p className="mt-2 text-[8.5px] leading-snug text-slate-600">
                Применяется ко всему окну. 100% — полностью непрозрачный виджет.
              </p>
            </div>

            <div className="glass-inset mt-2 space-y-2.5 rounded-xl px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-medium text-slate-300">Размер окна</span>
                <button
                  type="button"
                  onClick={() =>
                    setDraft({ ...draft, windowWidth: WINDOW_WIDTH, windowHeight: null })
                  }
                  disabled={draftWidth === WINDOW_WIDTH && draftHeight === null}
                  className="text-[8.5px] text-cyan-300/75 transition hover:text-cyan-200 disabled:text-slate-600"
                >
                  Сбросить (Авто)
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="window-width-range" className="text-[9.5px] text-slate-400">
                    Ширина
                  </label>
                  <span className="font-mono text-[9.5px] tabular-nums text-cyan-200/80">
                    {draftWidth} px
                  </span>
                </div>
                <input
                  id="window-width-range"
                  type="range"
                  min={MIN_WINDOW_WIDTH}
                  max={MAX_WINDOW_WIDTH}
                  step={4}
                  value={draftWidth}
                  onChange={(event) =>
                    setDraft({ ...draft, windowWidth: Number(event.target.value) })
                  }
                  className="mt-1.5 w-full"
                  style={{ '--range-progress': widthProgress } as CSSProperties}
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="window-height-range" className="text-[9.5px] text-slate-400">
                    Высота
                  </label>
                  <span className="flex items-center gap-1.5 font-mono text-[9.5px] tabular-nums text-cyan-200/80">
                    {draftHeight === null ? 'Авто (по контенту)' : `${draftHeight} px`}
                    {draftHeight !== null ? (
                      <button
                        type="button"
                        onClick={() => setDraft({ ...draft, windowHeight: null })}
                        className="rounded border border-cyan-300/20 bg-cyan-300/10 px-1 py-px font-sans text-[8px] text-cyan-100 transition hover:bg-cyan-300/20"
                      >
                        Авто
                      </button>
                    ) : null}
                  </span>
                </div>
                <input
                  id="window-height-range"
                  type="range"
                  min={MIN_WINDOW_HEIGHT}
                  max={MAX_WINDOW_HEIGHT}
                  step={10}
                  value={effectiveHeight}
                  onChange={(event) =>
                    setDraft({ ...draft, windowHeight: Number(event.target.value) })
                  }
                  className="mt-1.5 w-full"
                  style={{ '--range-progress': heightProgress } as CSSProperties}
                />
              </div>

              <p className="text-[8.5px] leading-snug text-slate-600">
                Основное и вынесенные окна также можно растягивать мышью за любой край или угол.
              </p>
            </div>

            <div className="mt-2 flex items-center justify-between rounded-xl border border-white/[0.07] bg-black/15 px-3 py-2.5">
              <div>
                <p className="text-[10.5px] text-slate-300">Поверх всех окон</p>
                <p className="mt-0.5 text-[8.5px] text-slate-600">alwaysOnTop / screen-saver</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draft.alwaysOnTop}
                onClick={() => setDraft({ ...draft, alwaysOnTop: !draft.alwaysOnTop })}
                className={`relative h-5 w-9 rounded-full border transition ${
                  draft.alwaysOnTop
                    ? 'border-cyan-300/30 bg-cyan-300/25'
                    : 'border-white/10 bg-white/[0.06]'
                }`}
              >
                <span
                  className={`absolute top-0.5 size-3.5 rounded-full bg-white shadow transition-all ${
                    draft.alwaysOnTop ? 'left-[18px]' : 'left-0.5'
                  }`}
                />
              </button>
            </div>

            <div className="mt-2 flex items-center justify-between rounded-xl border border-white/[0.07] bg-black/15 px-3 py-2.5">
              <div>
                <p className="text-[10.5px] text-slate-300">Запускать вместе с Windows</p>
                <p className="mt-0.5 text-[8.5px] text-slate-500">автозапуск при входе в систему</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoLaunch}
                disabled={autoLaunchBusy}
                onClick={() => void toggleAutoLaunch()}
                className={`relative h-5 w-9 rounded-full border transition disabled:opacity-50 ${
                  autoLaunch
                    ? 'border-cyan-300/30 bg-cyan-300/25'
                    : 'border-white/10 bg-white/[0.06]'
                }`}
              >
                <span
                  className={`absolute top-0.5 size-3.5 rounded-full bg-white shadow transition-all ${
                    autoLaunch ? 'left-[18px]' : 'left-0.5'
                  }`}
                />
              </button>
            </div>

            <div className="mt-2">
              <p className="mb-1.5 text-[10px] text-slate-400">Положение при запуске</p>
              <div className="grid grid-cols-2 gap-1.5">
                {CORNERS.map((corner: Corner) => (
                  <button
                    key={corner}
                    type="button"
                    onClick={() => setDraft({ ...draft, corner })}
                    className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-[9.5px] transition ${
                      draft.corner === corner
                        ? 'border-cyan-300/30 bg-cyan-300/[0.08] text-cyan-100'
                        : 'border-white/[0.07] bg-white/[0.02] text-slate-500 hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="relative block h-6 w-8 shrink-0 rounded border border-white/15 bg-black/20">
                      <span className={`corner-dot ${corner}`} />
                    </span>
                    <span>{CORNER_LABELS[corner]}</span>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[8.5px] leading-snug text-slate-600">
                Позиция применится после сохранения. Перетаскивание — за верхнюю панель.
              </p>
            </div>

            <div className="mt-2.5">
              <p className="mb-1.5 text-[10px] text-slate-400">Цветовой акцент</p>
              <div className="flex items-center gap-1.5">
                {ACCENT_THEMES.map((theme) => {
                  const meta = ACCENT_THEME_META[theme]
                  const selected = (draft.accentTheme ?? 'cyan') === theme
                  return (
                    <button
                      key={theme}
                      type="button"
                      onClick={() => {
                        setDraft({ ...draft, accentTheme: theme })
                        onPreviewAccent?.(theme)
                      }}
                      aria-pressed={selected}
                      title={meta.label}
                      className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[9px] transition ${
                        selected
                          ? 'border-white/25 bg-white/[0.08] text-white'
                          : 'border-white/[0.07] bg-white/[0.02] text-slate-400 hover:bg-white/[0.04]'
                      }`}
                    >
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: meta.color }}
                      />
                    </button>
                  )
                })}
              </div>
            </div>
          </section>

          <section>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-500">
                Блоки виджета
              </h3>
              <button
                type="button"
                onClick={() => {
                  const currentOrder = draft.sectionOrder ?? [...WIDGET_SECTIONS]
                  const restored = hiddenSections.filter((s) => !currentOrder.includes(s))
                  setDraft({
                    ...draft,
                    hiddenSections: [],
                    sectionOrder: [
                      ...currentOrder.filter((s) => !hiddenSections.includes(s)),
                      ...hiddenSections,
                      ...restored
                    ]
                  })
                }}
                disabled={hiddenSections.length === 0}
                className="text-[8.5px] text-cyan-300/70 transition hover:text-cyan-200 disabled:text-slate-700"
              >
                Показать все
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {WIDGET_SECTIONS.map((section) => {
                const hidden = hiddenSections.includes(section)
                const detached = !hidden && Boolean(draft.detachedWindows?.[section]?.detached)
                return (
                  <div
                    key={section}
                    className={`flex min-w-0 items-center justify-between gap-1 rounded-lg border px-2 py-1.5 transition ${
                      hidden
                        ? 'border-white/[0.06] bg-white/[0.015] text-slate-600'
                        : detached
                          ? 'border-cyan-300/25 bg-cyan-300/[0.06] text-slate-200'
                          : 'border-emerald-300/15 bg-emerald-300/[0.045] text-slate-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSection(section)}
                      aria-pressed={!hidden}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                    >
                      <span
                        className={`size-1.5 shrink-0 rounded-full ${
                          hidden
                            ? 'bg-slate-700'
                            : detached
                              ? 'bg-cyan-300/90'
                              : 'bg-emerald-300/80'
                        }`}
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-[9.5px]">
                          {SECTION_LABELS[section]}
                        </span>
                        <span className="block text-[8px] text-slate-500">
                          {hidden ? 'скрыт' : detached ? 'в отд. окне' : 'виден'}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleDetachSection(section)}
                      title={
                        detached
                          ? `Вернуть «${SECTION_LABELS[section]}» в основное окно`
                          : `Вынести «${SECTION_LABELS[section]}» в отдельное окно`
                      }
                      aria-label={
                        detached
                          ? `Вернуть ${SECTION_LABELS[section]} в основное окно`
                          : `Вынести ${SECTION_LABELS[section]} в отдельное окно`
                      }
                      className={`flex size-6 shrink-0 items-center justify-center rounded-md transition ${
                        detached
                          ? 'bg-cyan-300/15 text-cyan-200 hover:bg-cyan-300/25'
                          : 'text-slate-500 hover:bg-white/[0.06] hover:text-cyan-200'
                      }`}
                    >
                      {detached ? <CornerDownLeft size={11} /> : <Maximize2 size={11} />}
                    </button>
                  </div>
                )
              })}
            </div>
            <p className="mt-1.5 text-[8.5px] leading-snug text-slate-600">
              Кнопка справа на плитке или в заголовке блока выносит его в отдельное независимое окно.
              Порядок блоков меняется перетаскиванием карточек.
            </p>
            <p className="mt-2 text-[9.5px] leading-snug text-slate-400">
              Горячая клавиша: <span className="text-slate-200">{formatHotkey(HOTKEY)}</span>
            </p>
          </section>

          <section>
            <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-500">
              Режим «Не беспокоить»
            </h3>
            <div className="space-y-2 rounded-xl border border-white/[0.07] bg-black/15 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[10.5px] text-slate-200">Не беспокоить</p>
                  <p className="mt-0.5 text-[8.5px] text-slate-500">
                    Скрывает вспышки и поднятие прозрачности при новых событиях
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={dnd.enabled}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      dnd: {
                        ...dnd,
                        enabled: !dnd.enabled,
                        ...(dnd.enabled ? { until: null } : {})
                      }
                    })
                  }
                  className={`relative h-5 w-9 shrink-0 rounded-full border transition ${
                    dnd.enabled
                      ? 'border-amber-300/35 bg-amber-300/25'
                      : 'border-white/10 bg-white/[0.06]'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 size-3.5 rounded-full bg-white shadow transition-all ${
                      dnd.enabled ? 'left-[18px]' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2">
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      dnd: {
                        ...dnd,
                        until: new Date(Date.now() + 60 * 60 * 1000).toISOString()
                      }
                    })
                  }
                  className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[9px] text-slate-300 transition hover:bg-white/[0.08]"
                >
                  На 1 час
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = new Date()
                    target.setHours(8, 0, 0, 0)
                    if (target.getTime() <= Date.now()) target.setDate(target.getDate() + 1)
                    setDraft({
                      ...draft,
                      dnd: { ...dnd, until: target.toISOString() }
                    })
                  }}
                  className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[9px] text-slate-300 transition hover:bg-white/[0.08]"
                >
                  До утра (08:00)
                </button>
                {dnd.until && Date.parse(dnd.until) > Date.now() ? (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        dnd: { ...dnd, until: null }
                      })
                    }
                    className="rounded-lg border border-amber-300/25 bg-amber-300/10 px-2 py-1 text-[9px] text-amber-200 transition hover:bg-amber-300/20"
                  >
                    Сбросить (до{' '}
                    {new Date(dnd.until).toLocaleTimeString('ru-RU', {
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                    )
                  </button>
                ) : null}
              </div>

              <div className="border-t border-white/[0.06] pt-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] text-slate-300">По расписанию</p>
                    <p className="text-[8.5px] text-slate-500">Ежедневный ночной режим</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={dnd.scheduleEnabled}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        dnd: { ...dnd, scheduleEnabled: !dnd.scheduleEnabled }
                      })
                    }
                    className={`relative h-5 w-9 shrink-0 rounded-full border transition ${
                      dnd.scheduleEnabled
                        ? 'border-cyan-300/30 bg-cyan-300/25'
                        : 'border-white/10 bg-white/[0.06]'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 size-3.5 rounded-full bg-white shadow transition-all ${
                        dnd.scheduleEnabled ? 'left-[18px]' : 'left-0.5'
                      }`}
                    />
                  </button>
                </div>
                {dnd.scheduleEnabled ? (
                  <div className="mt-2 flex items-center gap-2 text-[9.5px] text-slate-300">
                    <span>с</span>
                    <input
                      type="time"
                      value={dnd.scheduleStart}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          dnd: { ...dnd, scheduleStart: event.target.value }
                        })
                      }
                      className="rounded-lg border border-white/10 bg-black/30 px-2 py-1 font-mono text-[10px] text-slate-200 outline-none focus:border-cyan-300/35"
                    />
                    <span>до</span>
                    <input
                      type="time"
                      value={dnd.scheduleEnd}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          dnd: { ...dnd, scheduleEnd: event.target.value }
                        })
                      }
                      className="rounded-lg border border-white/10 bg-black/30 px-2 py-1 font-mono text-[10px] text-slate-200 outline-none focus:border-cyan-300/35"
                    />
                  </div>
                ) : null}
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2">
                <div>
                  <p className="text-[10px] text-slate-300">Авто в играх и полном экране</p>
                  <p className="text-[8.5px] text-slate-500">
                    Включать при полноэкранном приложении или игре
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={dnd.fullscreenAuto}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      dnd: { ...dnd, fullscreenAuto: !dnd.fullscreenAuto }
                    })
                  }
                  className={`relative h-5 w-9 shrink-0 rounded-full border transition ${
                    dnd.fullscreenAuto
                      ? 'border-cyan-300/30 bg-cyan-300/25'
                      : 'border-white/10 bg-white/[0.06]'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 size-3.5 rounded-full bg-white shadow transition-all ${
                      dnd.fullscreenAuto ? 'left-[18px]' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-white/[0.07] bg-black/15 px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[10.5px] font-medium text-slate-200">
                  Pulse Overlay {appVersion ? `v${appVersion}` : ''}
                </p>
                <p className="mt-0.5 text-[9px] text-slate-400">
                  {updateResult
                    ? updateResult.available
                      ? `Доступна новая версия v${updateResult.latestVersion}`
                      : 'Установлена последняя версия'
                    : 'Проверка релизов на GitHub'}
                </p>
              </div>
              {updateResult?.available ? (
                <button
                  type="button"
                  disabled={updateInstalling}
                  onClick={() => void runUpdate(false)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-cyan-300/30 bg-cyan-300/15 px-2.5 py-1 text-[9.5px] font-medium text-cyan-100 transition hover:bg-cyan-300/25 disabled:opacity-50"
                >
                  {updateInstalling ? (
                    <RefreshCw size={11} className="animate-spin" />
                  ) : (
                    <Download size={11} />
                  )}
                  {updateInstalling ? 'Обновляю…' : 'Обновить'}
                </button>
              ) : (
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={checkingUpdates || updateInstalling}
                    onClick={() => void checkUpdates()}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[9.5px] text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-50"
                  >
                    <RefreshCw size={11} className={checkingUpdates ? 'animate-spin' : ''} />
                    {checkingUpdates ? 'Проверка…' : 'Проверить'}
                  </button>
                  <button
                    type="button"
                    disabled={updateInstalling}
                    onClick={() => void runUpdate(true)}
                    title="Скачать и установить последнюю версию с GitHub принудительно"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-2 py-1 text-[9.5px] font-medium text-cyan-100 transition hover:bg-cyan-300/20 disabled:opacity-50"
                  >
                    {updateInstalling ? (
                      <RefreshCw size={11} className="animate-spin" />
                    ) : (
                      <Download size={11} />
                    )}
                    {updateInstalling ? 'Обновляю…' : 'Принуд.'}
                  </button>
                </div>
              )}
            </div>
            {updateError ? (
              <div className="mt-1.5 flex items-center justify-between gap-2 text-[9px] text-amber-200/85">
                <span className="truncate" title={updateError}>
                  {updateError}
                </span>
                {updateResult ? (
                  <button
                    type="button"
                    onClick={() => {
                      void window.widgetApi.app.openExternal(updateResult.releaseUrl)
                    }}
                    className="shrink-0 underline decoration-amber-200/40 underline-offset-2 hover:text-amber-100"
                  >
                    Открыть релиз
                  </button>
                ) : null}
              </div>
            ) : null}
            {onOpenOnboarding ? (
              <div className="mt-2 border-t border-white/[0.06] pt-2">
                <button
                  type="button"
                  onClick={onOpenOnboarding}
                  className="text-[9.5px] text-cyan-200/80 transition hover:text-cyan-100"
                >
                  Запустить мастер настройки (мессенджеры, город, ленты)…
                </button>
              </div>
            ) : null}
          </section>
          </>
          ) : null}

          {tab === 'content' ? (
          <>
          <section>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-500">
                Город (Погода и Пробки)
              </h3>
              <span className="text-[8px] text-cyan-300/60">Open-Meteo · Пробки</span>
            </div>
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.018] p-2.5">
              <div className="flex items-start gap-2">
                <MapPin size={13} className="mt-0.5 shrink-0 text-cyan-300/80" />
                <div className="min-w-0">
                  <p className="truncate text-[10.5px] font-medium text-slate-200">
                    {weatherLocation.name}
                  </p>
                  <p className="truncate text-[8.5px] text-slate-500">
                    {[weatherLocation.admin1, weatherLocation.country]
                      .filter(Boolean)
                      .join(', ') || 'Текущий город'}
                    {trafficLocation.name && trafficLocation.name !== weatherLocation.name
                      ? ` · Пробки: ${trafficLocation.name}`
                      : ''}
                  </p>
                </div>
              </div>

              <div className="relative mt-2">
                <Search
                  size={12}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-600"
                />
                <input
                  type="search"
                  value={cityQuery}
                  onChange={(event) => setCityQuery(event.target.value)}
                  placeholder="Найти город или населённый пункт…"
                  className="w-full rounded-lg border border-white/10 bg-black/25 py-1.5 pl-7 pr-8 text-[10px] text-slate-300 outline-none transition placeholder:text-slate-700 focus:border-cyan-300/30 focus:ring-2 focus:ring-cyan-300/10"
                />
                {citySearching ? (
                  <Loader2
                    size={12}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 animate-spin text-cyan-300/60"
                  />
                ) : null}
              </div>

              {cityQuery.trim().length >= 2 ? (
                <div className="mt-1 max-h-32 overflow-y-auto rounded-lg border border-white/[0.08] bg-[#0b111e]">
                  {cityResults.length > 0 ? (
                    cityResults.map((city) => (
                      <button
                        key={city.id}
                        type="button"
                        onClick={() => {
                          const nextWeather = {
                            name: city.name,
                            latitude: city.latitude,
                            longitude: city.longitude,
                            ...(city.country ? { country: city.country } : {}),
                            ...(city.admin1 ? { admin1: city.admin1 } : {}),
                            ...(city.timezone ? { timezone: city.timezone } : {})
                          }
                          setDraft((prev) => ({
                            ...prev,
                            weatherLocation: nextWeather
                          }))
                          setCityQuery('')
                          setCityResults([])
                          void window.widgetApi.traffic
                            .searchCities(city.name)
                            .then((matches) => {
                              if (matches.length === 0) return
                              const best = matches[0]
                              setDraft((prev) => ({
                                ...prev,
                                trafficLocation: {
                                  name: best.name,
                                  regionId: best.id,
                                  ...(best.subtitle ? { subtitle: best.subtitle } : {}),
                                  ...(best.latitude !== undefined ? { latitude: best.latitude } : {}),
                                  ...(best.longitude !== undefined ? { longitude: best.longitude } : {})
                                }
                              }))
                            })
                            .catch(() => undefined)
                        }}
                        className="flex w-full items-center justify-between gap-2 border-b border-white/[0.04] px-2.5 py-1.5 text-left transition last:border-0 hover:bg-white/[0.055]"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-[10px] text-slate-300">
                            {city.name}
                          </span>
                          <span className="block truncate text-[8px] text-slate-600">
                            {[city.admin1, city.country].filter(Boolean).join(', ')}
                          </span>
                        </span>
                        <span className="shrink-0 font-mono text-[8px] text-slate-700">
                          {city.latitude.toFixed(2)}, {city.longitude.toFixed(2)}
                        </span>
                      </button>
                    ))
                  ) : !citySearching && !cityError ? (
                    <p className="px-2.5 py-2 text-[9px] text-slate-600">Ничего не найдено</p>
                  ) : null}
                </div>
              ) : null}

              {cityError ? (
                <p className="mt-1.5 text-[8.5px] leading-snug text-rose-300/80">{cityError}</p>
              ) : null}
            </div>
            <p className="mt-1.5 text-[8.5px] leading-snug text-slate-600">
              Выбранный город используется сразу для прогноза погоды и загруженности дорог.
            </p>
          </section>

          <section>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-500">
                Ленты новостей и Telegram
              </h3>
              <span className="text-[8.5px] text-slate-500">{feedCount} источников</span>
            </div>
            <div className="glass-inset mb-2.5 rounded-xl px-3 py-2.5">
              <div className="flex items-center justify-between">
                <label htmlFor="news-limit-range" className="text-[10px] text-slate-300">
                  Количество строчек новостей
                </label>
                <span className="font-mono text-[10px] tabular-nums text-cyan-200/90">
                  {newsLimit}
                </span>
              </div>
              <input
                id="news-limit-range"
                type="range"
                min={MIN_NEWS_LIMIT}
                max={MAX_NEWS_LIMIT}
                step={1}
                value={newsLimit}
                onChange={(event) =>
                  setDraft({ ...draft, newsLimit: Number(event.target.value) })
                }
                className="mt-2 w-full"
                style={{ '--range-progress': newsLimitProgress } as CSSProperties}
              />

              <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5">
                <label htmlFor="news-refresh-range" className="text-[10px] text-slate-300">
                  Обновление новостей
                </label>
                <span className="font-mono text-[10px] tabular-nums text-cyan-200/90">
                  {formatRefreshInterval(newsRefreshSec)}
                </span>
              </div>
              <input
                id="news-refresh-range"
                type="range"
                min={0}
                max={NEWS_REFRESH_OPTIONS_SEC.length - 1}
                step={1}
                value={newsRefreshIndex}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    newsRefreshSec: NEWS_REFRESH_OPTIONS_SEC[Number(event.target.value)]
                  })
                }
                className="mt-2 w-full"
                style={{ '--range-progress': newsRefreshProgress } as CSSProperties}
              />
              <div className="mt-1 flex justify-between text-[8.5px] text-slate-500">
                <span>5 сек</span>
                <span>30 сек</span>
                <span>5 мин</span>
                <span>10 мин</span>
              </div>
            </div>
            <textarea
              value={feedsText}
              onChange={(event) => setFeedsText(event.target.value)}
              rows={5}
              spellCheck={false}
              placeholder="https://t.me/if_market_news"
              className="w-full resize-none rounded-xl border border-white/10 bg-black/25 px-3 py-2 font-mono text-[9.5px] leading-relaxed text-slate-300 outline-none transition placeholder:text-slate-700 focus:border-cyan-300/30 focus:ring-2 focus:ring-cyan-300/10"
            />
            <div className="mt-2 flex items-center gap-1.5">
              <input
                type="text"
                value={feedDiscoverInput}
                onChange={(event) => {
                  setFeedDiscoverInput(event.target.value)
                  if (feedDiscoverMessage) setFeedDiscoverMessage(null)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    runDiscoverFeed()
                  }
                }}
                placeholder="Вставьте сайт, @канал или RSS — найдём автоматически…"
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5 text-[10px] text-slate-200 outline-none placeholder:text-slate-600 focus:border-cyan-300/30"
              />
              <button
                type="button"
                disabled={feedDiscovering || !feedDiscoverInput.trim()}
                onClick={runDiscoverFeed}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-2.5 py-1.5 text-[9.5px] font-medium text-cyan-100 transition hover:bg-cyan-300/20 disabled:opacity-40"
              >
                {feedDiscovering ? (
                  <Loader2 size={11} className="animate-spin" />
                ) : (
                  <Search size={11} />
                )}
                {feedDiscovering ? 'Поиск…' : 'Найти'}
              </button>
            </div>
            {feedDiscoverMessage ? (
              <p
                className={`mt-1 text-[9px] ${
                  feedDiscoverMessage.type === 'error'
                    ? 'text-rose-300/85'
                    : 'text-emerald-300/85'
                }`}
              >
                {feedDiscoverMessage.text}
              </p>
            ) : null}
            <p className="mt-1.5 text-[9px] leading-snug text-slate-400">
              По одному URL на строку (без ограничения количества): поддерживаются RSS/Atom и публичные каналы{' '}
              <span className="text-slate-300">https://t.me/...</span>.
            </p>
            {(() => {
              const activeFeeds = parseFeeds(feedsText).feeds
              const createGroup = (): void => {
                const name = newGroupName.trim()
                if (!name) return
                const id = `grp-${Date.now().toString(36)}`
                const nextGroup: NewsGroup = { id, name: name.slice(0, 80), feeds: [] }
                setDraft((prev) => ({
                  ...prev,
                  newsGroups: [...(prev.newsGroups ?? []), nextGroup]
                }))
                setNewGroupName('')
              }
              const removeGroup = (groupId: string): void => {
                setDraft((prev) => ({
                  ...prev,
                  newsGroups: (prev.newsGroups ?? []).filter((g) => g.id !== groupId),
                  activeNewsGroupId:
                    prev.activeNewsGroupId === groupId ? null : prev.activeNewsGroupId
                }))
              }
              const toggleFeedInGroup = (groupId: string, feedUrl: string): void => {
                setDraft((prev) => ({
                  ...prev,
                  newsGroups: (prev.newsGroups ?? []).map((g) => {
                    if (g.id !== groupId) return g
                    const exists = g.feeds.includes(feedUrl)
                    return {
                      ...g,
                      feeds: exists
                        ? g.feeds.filter((url) => url !== feedUrl)
                        : [...g.feeds, feedUrl]
                    }
                  })
                }))
              }
              return (
                <div className="mt-2.5 space-y-2 rounded-xl border border-white/[0.07] bg-black/15 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[9.5px] font-medium text-slate-300">
                      Папки / группы лент
                    </span>
                    <span className="text-[8.5px] text-slate-500">{newsGroups.length} папок</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={newGroupName}
                      onChange={(event) => setNewGroupName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault()
                          createGroup()
                        }
                      }}
                      placeholder="Название папки (напр. Финансы, IT)…"
                      className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/25 px-2.5 py-1 text-[10px] text-slate-200 outline-none placeholder:text-slate-600 focus:border-cyan-300/30"
                    />
                    <button
                      type="button"
                      onClick={createGroup}
                      disabled={!newGroupName.trim()}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-2 py-1 text-[9.5px] font-medium text-cyan-100 transition hover:bg-cyan-300/20 disabled:opacity-40"
                    >
                      <FolderPlus size={11} />
                      Создать
                    </button>
                  </div>
                  {newsGroups.length > 0 ? (
                    <div className="space-y-2">
                      {newsGroups.map((group) => (
                        <div
                          key={group.id}
                          className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-[10px] font-medium text-slate-200">
                              {group.name}{' '}
                              <span className="text-[8.5px] text-slate-500">
                                ({group.feeds.length})
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => removeGroup(group.id)}
                              className="text-slate-500 transition hover:text-rose-300"
                              title="Удалить папку"
                              aria-label={`Удалить папку ${group.name}`}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                          {activeFeeds.length > 0 ? (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {activeFeeds.map((feedUrl) => {
                                const included = group.feeds.includes(feedUrl)
                                const shortLabel = feedUrl
                                  .replace(/^https?:\/\/(www\.)?/i, '')
                                  .replace(/^t\.me\//i, '@')
                                return (
                                  <button
                                    key={feedUrl}
                                    type="button"
                                    onClick={() => toggleFeedInGroup(group.id, feedUrl)}
                                    className={`max-w-[160px] truncate rounded border px-1.5 py-0.5 font-mono text-[8.5px] transition ${
                                      included
                                        ? 'border-cyan-300/35 bg-cyan-300/15 text-cyan-100'
                                        : 'border-white/[0.06] bg-black/20 text-slate-500 hover:text-slate-300'
                                    }`}
                                    title={feedUrl}
                                  >
                                    {shortLabel}
                                  </button>
                                )
                              })}
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              )
            })()}
            {(() => {
              const activeFeeds = parseFeeds(feedsText).feeds
              if (activeFeeds.length === 0) return null
              const nextPriority: Record<NewsPriority, NewsPriority> = {
                normal: 'high',
                high: 'low',
                low: 'normal'
              }
              const priorityLabel: Record<NewsPriority, string> = {
                high: 'Высокий',
                normal: 'Обычный',
                low: 'Низкий'
              }
              const priorityClass: Record<NewsPriority, string> = {
                high: 'border-amber-400/35 bg-amber-400/15 text-amber-200',
                normal: 'border-white/10 bg-white/5 text-slate-300',
                low: 'border-white/5 bg-black/25 text-slate-500'
              }
              return (
                <div className="mt-2.5 space-y-1">
                  <div className="text-[9.5px] font-medium text-slate-400">Приоритет источников</div>
                  {activeFeeds.map((feedUrl) => {
                    const current: NewsPriority = draft.newsFeedPriorities?.[feedUrl] ?? 'normal'
                    const displayUrl = feedUrl.replace(/^https?:\/\/(www\.)?/i, '')
                    return (
                      <div
                        key={feedUrl}
                        className="flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-black/20 px-2.5 py-1"
                      >
                        <span className="min-w-0 flex-1 truncate font-mono text-[9px] text-slate-300">
                          {displayUrl}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              newsFeedPriorities: {
                                ...(prev.newsFeedPriorities ?? {}),
                                [feedUrl]: nextPriority[current]
                              }
                            }))
                          }
                          className={`shrink-0 rounded-md border px-2 py-0.5 text-[9px] font-medium transition hover:brightness-110 ${priorityClass[current]}`}
                        >
                          {priorityLabel[current]}
                        </button>
                      </div>
                    )
                  })}
                </div>
              )
            })()}
          </section>
          </>
          ) : null}

          {tab === 'messengers' ? (
          <>
          <section>
            <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-500">
              Формат отображения
            </h3>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'tabs', label: 'Вкладки', hint: 'Отдельно по каждому' },
                  { id: 'feed', label: 'Единая лента', hint: 'Все сообщения вместе' }
                ] as const
              ).map((option) => {
                const selected = (draft.messengerView ?? 'tabs') === option.id
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setDraft({ ...draft, messengerView: option.id })}
                    className={`rounded-lg border px-2.5 py-2 text-left transition ${
                      selected
                        ? 'border-cyan-300/30 bg-cyan-300/[0.08] text-cyan-100'
                        : 'border-white/[0.07] bg-white/[0.02] text-slate-400 hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="block text-[10px] font-medium">{option.label}</span>
                    <span className="block text-[8.5px] text-slate-500">{option.hint}</span>
                  </button>
                )
              })}
            </div>
            <div className="glass-inset mt-2 rounded-xl px-3 py-2.5">
              <div className="flex items-center justify-between">
                <label htmlFor="messenger-limit-range" className="text-[10px] text-slate-300">
                  Количество сообщений
                </label>
                <span className="font-mono text-[10px] tabular-nums text-cyan-200/90">
                  {messengerLimit}
                </span>
              </div>
              <input
                id="messenger-limit-range"
                type="range"
                min={MIN_MESSENGER_LIMIT}
                max={MAX_MESSENGER_LIMIT}
                step={1}
                value={messengerLimit}
                onChange={(event) =>
                  setDraft({ ...draft, messengerLimit: Number(event.target.value) })
                }
                className="mt-2 w-full"
                style={{ '--range-progress': messengerLimitProgress } as CSSProperties}
              />
              <p className="mt-1.5 text-[8.5px] text-slate-500">
                Применяется и для вкладок, и для единой ленты в основном окне.
              </p>
            </div>
          </section>

          <section>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-500">
                Вкладки мессенджеров
              </h3>
              <button
                type="button"
                onClick={() => setDraft({ ...draft, hiddenMessengers: [] })}
                disabled={hiddenMessengers.length === 0}
                className="text-[8.5px] text-cyan-300/70 transition hover:text-cyan-200 disabled:text-slate-700"
              >
                Показать все
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {WEB_SERVICES.map((id) => {
                const hidden = hiddenMessengers.includes(id)
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => toggleMessenger(id)}
                    aria-pressed={!hidden}
                    className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition ${
                      hidden
                        ? 'border-white/[0.06] bg-white/[0.015] text-slate-600'
                        : 'border-emerald-300/15 bg-emerald-300/[0.045] text-slate-300'
                    }`}
                  >
                    <span
                      className={`size-1.5 shrink-0 rounded-full ${
                        hidden ? 'bg-slate-700' : 'bg-emerald-300/80'
                      }`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[10px]">{WEB_SERVICE_META[id].name}</span>
                      <span className="block text-[8px] text-slate-600">
                        {hidden ? 'скрыта' : 'показана'}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
            <p className="mt-1.5 text-[8.5px] leading-snug text-slate-600">
              Скрытые вкладки не отображаются в блоке «Мессенджеры». Сами web-сессии при этом
              остаются подключёнными.
            </p>
          </section>

          <section>
            <h3 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-500">
              Источник сообщений
            </h3>
            <div className="space-y-1.5">
              {SOURCE_OPTIONS.map((option) => {
                const selected = draft.messengerSource === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setDraft({ ...draft, messengerSource: option.value })}
                    className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition ${
                      selected
                        ? 'border-cyan-300/25 bg-cyan-300/[0.07]'
                        : 'border-white/[0.07] bg-white/[0.015] hover:bg-white/[0.035]'
                    }`}
                  >
                    <span
                      className={`flex size-4 shrink-0 items-center justify-center rounded-full border ${
                        selected ? 'border-cyan-300 bg-cyan-300/15' : 'border-white/20'
                      }`}
                    >
                      {selected ? <span className="size-1.5 rounded-full bg-cyan-300" /> : null}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[10.5px] font-medium text-slate-300">
                        {option.title}
                      </span>
                      <span className="block text-[8.5px] text-slate-600">{option.hint}</span>
                    </span>
                    {option.value === 'web' ? (
                      <span className="shrink-0 text-[8px] text-cyan-300/70">локально</span>
                    ) : option.value !== 'demo' ? (
                      <span
                        className={`shrink-0 text-[8px] ${
                          selected ? selectedStatus.className : 'text-slate-600'
                        }`}
                      >
                        {integrationLabel(
                          option.value === 'system'
                            ? capabilities?.system
                            : capabilities?.matrix
                        ).text}
                      </span>
                    ) : (
                      <span className="shrink-0 text-[8px] text-emerald-300/70">готово</span>
                    )}
                  </button>
                )
              })}
            </div>
            {draft.messengerSource === 'matrix' && selectedCapability ? (
              <p
                className={`mt-2 rounded-lg border px-2.5 py-2 text-[8.5px] leading-relaxed ${
                  selectedCapability.available
                    ? 'border-emerald-300/20 bg-emerald-300/[0.06] text-emerald-100/80'
                    : 'border-amber-300/15 bg-amber-300/[0.055] text-amber-100/65'
                }`}
              >
                {selectedCapability.reason}
              </p>
            ) : null}
            {draft.messengerSource === 'system' ? (
              <div className="mt-2.5 space-y-2.5 rounded-xl border border-white/[0.08] bg-black/20 p-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <ShieldCheck
                      size={14}
                      className={`mt-0.5 shrink-0 ${
                        capabilities?.system.access === 'allowed'
                          ? 'text-emerald-300'
                          : capabilities?.system.access === 'denied'
                            ? 'text-amber-300'
                            : 'text-cyan-300'
                      }`}
                    />
                    <div>
                      <p className="text-[10px] font-medium text-slate-200">
                        Доступ к уведомлениям Windows:{' '}
                        <span className={selectedStatus.className}>
                          {capabilities?.system.access === 'allowed'
                            ? 'разрешён'
                            : capabilities?.system.access === 'denied'
                              ? 'запрещён'
                              : capabilities?.system.access === 'unspecified'
                                ? 'ожидает запроса'
                                : capabilities
                                  ? 'недоступен'
                                  : 'проверка…'}
                        </span>
                      </p>
                      <p className="mt-0.5 text-[8.5px] leading-relaxed text-slate-400">
                        {capabilities?.system.reason ??
                          'Проверяю статус WinRT UserNotificationListener…'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={probingSystemAccess}
                    onClick={() => void checkSystemAccess()}
                    className="inline-flex items-center gap-1 rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-2.5 py-1 text-[9px] font-medium text-cyan-100 transition hover:bg-cyan-300/20 disabled:opacity-50"
                  >
                    <RefreshCw size={10} className={probingSystemAccess ? 'animate-spin' : ''} />
                    {probingSystemAccess ? 'Проверяю…' : 'Проверить доступ'}
                  </button>
                  <button
                    type="button"
                    onClick={openSystemPrivacySettings}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[9px] text-slate-300 transition hover:bg-white/[0.08] hover:text-white"
                  >
                    <ExternalLink size={10} />
                    Параметры Windows
                  </button>
                </div>

                <div className="border-t border-white/[0.06] pt-2">
                  <p className="mb-1.5 text-[9.5px] font-medium text-slate-400">
                    Фильтр перехватываемых приложений
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        {
                          id: 'messengers',
                          label: 'Только мессенджеры',
                          hint: 'Telegram, WhatsApp, VK, MAX'
                        },
                        {
                          id: 'all',
                          label: 'Все приложения',
                          hint: 'Любые уведомления Windows'
                        }
                      ] as const
                    ).map((mode) => {
                      const active = (draft.systemNotificationFilter ?? 'messengers') === mode.id
                      return (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() =>
                            setDraft({ ...draft, systemNotificationFilter: mode.id })
                          }
                          className={`rounded-lg border px-2 py-1.5 text-left transition ${
                            active
                              ? 'border-cyan-300/30 bg-cyan-300/[0.09] text-cyan-100'
                              : 'border-white/[0.07] bg-white/[0.02] text-slate-400 hover:bg-white/[0.04]'
                          }`}
                        >
                          <span className="block text-[9.5px] font-medium">{mode.label}</span>
                          <span className="block text-[8px] text-slate-500">{mode.hint}</span>
                        </button>
                      )
                    })}
                  </div>
                  <p className="mt-1.5 text-[8px] leading-snug text-slate-500">
                    Если доступ запрещён, откройте «Параметры Windows → Конфиденциальность и защита → Уведомления» и включите «Доступ к уведомлениям».
                  </p>
                </div>
              </div>
            ) : null}
            {draft.messengerSource === 'web' ? (
              <section>
                <h3 className="mb-1 text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-500">
                  Web-сессии
                </h3>
                <WebConnections />
              </section>
            ) : null}
          </section>
          </>
          ) : null}

          {error ? (
            <p className="rounded-lg border border-rose-300/20 bg-rose-300/[0.07] px-2.5 py-2 text-[9.5px] leading-snug text-rose-200">
              {error}
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-white/[0.08] bg-black/20 px-4 py-3">
          <button
            type="button"
            onClick={() => void reset()}
            disabled={saving}
            className={`flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[10px] transition disabled:opacity-40 ${
              confirmReset
                ? 'border border-rose-300/35 bg-rose-400/20 font-medium text-rose-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <RotateCcw size={11} />
            {confirmReset ? 'Точно сбросить?' : 'Сбросить'}
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-lg border border-white/10 px-3 py-1.5 text-[10px] text-slate-400 transition hover:bg-white/[0.05] hover:text-slate-200 disabled:opacity-40"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={() => void save()}
              disabled={saving}
              className="flex items-center gap-1.5 rounded-lg border border-cyan-300/25 bg-cyan-300/15 px-3 py-1.5 text-[10px] font-medium text-cyan-100 transition hover:bg-cyan-300/20 disabled:opacity-50"
            >
              <Check size={11} />
              {saving ? 'Сохраняю…' : 'Сохранить'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
