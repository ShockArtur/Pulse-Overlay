import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { JSX } from 'react'
import {
  Activity,
  Car,
  CloudSun,
  CornerDownLeft,
  Download,
  GripVertical,
  MessagesSquare,
  Music2,
  Newspaper,
  RefreshCw,
  Sparkles,
  Timer,
  TriangleAlert,
  X
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type {
  AccentTheme,
  DndStatus,
  LastUpdateStatus,
  ResolvedTheme,
  Settings,
  UpdateInfo,
  UpdateProgress,
  WebServiceId,
  WidgetSection,
  ZodiacSign
} from '../../shared/types'
import { WIDGET_SECTIONS } from '../../shared/types'
import {
  DEFAULT_MESSENGER_FEED_LIMIT,
  DEFAULT_MESSENGER_TAB_LIMIT,
  HOTKEY,
  MAX_WINDOW_HEIGHT,
  MAX_WINDOW_WIDTH,
  MIN_DETACHED_HEIGHT,
  MIN_DETACHED_WIDTH,
  MIN_WINDOW_HEIGHT,
  MIN_WINDOW_WIDTH,
  RELEASE_NOTES,
  SECTION_LABELS,
  WINDOW_HEIGHT
} from '../../shared/defaults'
import { DndModal } from './components/DndModal'
import { Header } from './components/Header'
import { HoroscopeWidget } from './components/HoroscopeWidget'
import { MediaWidget } from './components/MediaWidget'
import { MessengerWidget } from './components/MessengerWidget'
import { NewsWidget } from './components/NewsWidget'
import { OnboardingModal } from './components/OnboardingModal'
import { ResizeHandles } from './components/ResizeHandles'
import { TimerWidget } from './components/TimerWidget'
import { WeatherWidget } from './components/WeatherWidget'
import { SettingsModal } from './components/SettingsModal'
import { TrafficWidget } from './components/TrafficWidget'
import { WhatsNewModal } from './components/WhatsNewModal'
import { usePomodoro } from './hooks/usePomodoro'
import { formatHotkey, formatIpcError } from './utils/format'

const hasBridge = typeof window !== 'undefined' && typeof window.widgetApi !== 'undefined'

const SECTION_ICONS: Record<WidgetSection, LucideIcon> = {
  messengers: MessagesSquare,
  media: Music2,
  timer: Timer,
  news: Newspaper,
  weather: CloudSun,
  traffic: Car,
  horoscope: Sparkles
}

function detectDetachedSection(): WidgetSection | null {
  if (typeof window === 'undefined') return null
  const raw = new URLSearchParams(window.location.search).get('section')
  if (raw && (WIDGET_SECTIONS as readonly string[]).includes(raw)) {
    return raw as WidgetSection
  }
  return null
}

export default function App(): JSX.Element {
  const [detachedSection] = useState<WidgetSection | null>(() => detectDetachedSection())
  const [settings, setSettings] = useState<Settings | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [horoscopeOpen, setHoroscopeOpen] = useState(false)
  const [dndMenuOpen, setDndMenuOpen] = useState(false)
  const pomodoro = usePomodoro()
  const [onboardingOpen, setOnboardingOpen] = useState(false)
  const [whatsNewOpen, setWhatsNewOpen] = useState(false)
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null)
  const [updateDismissed, setUpdateDismissed] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [updateProgress, setUpdateProgress] = useState<UpdateProgress | null>(null)
  const [updateError, setUpdateError] = useState<string | null>(null)
  const [lastUpdateError, setLastUpdateError] = useState<LastUpdateStatus | null>(null)
  const [previewAccent, setPreviewAccent] = useState<AccentTheme | null>(null)
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>('dark')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const [draggedSection, setDraggedSection] = useState<WidgetSection | null>(null)
  const [dragOverSection, setDragOverSection] = useState<WidgetSection | null>(null)
  const [dndStatus, setDndStatus] = useState<DndStatus>({
    active: false,
    reasons: [],
    until: null
  })
  const headerRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const dockRef = useRef<HTMLDivElement>(null)
  const footerRef = useRef<HTMLElement>(null)
  const lastSentHeightRef = useRef<number | null>(null)
  const lastSentForceRef = useRef<boolean | null>(null)
  const isResizingRef = useRef(false)

  useEffect(() => {
    if (!hasBridge) return
    let alive = true
    setLoadError(null)
    window.widgetApi.settings
      .get()
      .then((value) => {
        if (!alive) return
        setSettings(value)
        if (!detachedSection && value.onboardingCompleted === false) {
          setOnboardingOpen(true)
        } else if (!detachedSection && value.seenAppVersion !== RELEASE_NOTES.version) {
          setWhatsNewOpen(true)
          void window.widgetApi.settings
            .save({ seenAppVersion: RELEASE_NOTES.version })
            .then((saved) => {
              if (alive) setSettings(saved)
            })
            .catch((error: unknown) => {
              console.warn('Failed to mark release notes as seen:', error)
            })
        }
      })
      .catch((error: unknown) => {
        if (!alive) return
        setLoadError(formatIpcError(error, 'Не удалось загрузить настройки'))
      })
    return () => {
      alive = false
    }
  }, [detachedSection, reloadToken])

  useEffect(() => {
    if (!hasBridge) return
    return window.widgetApi.settings.onChange((next) => {
      setSettings(next)
    })
  }, [])

  useEffect(() => {
    if (!hasBridge) return
    void window.widgetApi.dnd.getStatus().then(setDndStatus).catch(() => undefined)
    return window.widgetApi.dnd.onUpdate(setDndStatus)
  }, [])

  useEffect(() => {
    if (!hasBridge) return
    void window.widgetApi.app.getResolvedTheme().then(setResolvedTheme).catch(() => undefined)
    return window.widgetApi.events.onThemeChanged(setResolvedTheme)
  }, [])

  useEffect(() => {
    const accent = previewAccent ?? settings?.accentTheme ?? 'cyan'
    document.documentElement.dataset.accent = accent
    document.documentElement.dataset.theme = resolvedTheme
    document.documentElement.dataset.backdrop = settings?.backdropMaterial ?? 'solid'
  }, [previewAccent, resolvedTheme, settings?.accentTheme, settings?.backdropMaterial])

  useEffect(() => {
    if (!hasBridge || detachedSection) return
    return window.widgetApi.events.onOpenSettings(() => setSettingsOpen(true))
  }, [detachedSection])

  useEffect(() => {
    if (!hasBridge || detachedSection) return
    let alive = true
    void window.widgetApi.app
      .getUpdateProgress()
      .then((progress) => {
        if (!alive) return
        setUpdateProgress(progress)
        if (progress.active) setUpdating(true)
      })
      .catch(() => undefined)
    const unsubscribe = window.widgetApi.app.onUpdateProgress((progress) => {
      setUpdateProgress(progress)
      setUpdating(progress.active)
      if (progress.stage === 'error' && progress.message) {
        setUpdateError(progress.message)
      }
    })
    void window.widgetApi.app
      .getLastUpdateStatus()
      .then((status) => {
        if (alive && status?.status === 'error') {
          setLastUpdateError(status)
        }
      })
      .catch(() => undefined)
    return () => {
      alive = false
      unsubscribe()
    }
  }, [detachedSection])

  useEffect(() => {
    if (!hasBridge || detachedSection) return
    let alive = true
    const timer = window.setTimeout(() => {
      void window.widgetApi.app
        .checkUpdates()
        .then((info) => {
          if (alive && info.available) setUpdateInfo(info)
        })
        .catch(() => undefined)
    }, 4000)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [detachedSection])

  const openSettings = useCallback(() => {
    if (detachedSection) {
      void window.widgetApi.window.openSettings()
      return
    }
    if (settings) setSettingsOpen(true)
  }, [detachedSection, settings])

  const onSaved = useCallback((next: Settings) => {
    setSettings(next)
  }, [])

  const changeZodiacSign = useCallback(async (sign: ZodiacSign) => {
    const saved = await window.widgetApi.settings.save({ zodiacSign: sign })
    setSettings(saved)
  }, [])

  const toggleAlwaysOnTop = useCallback(async () => {
    if (!settings) return
    try {
      const saved = await window.widgetApi.settings.save({ alwaysOnTop: !settings.alwaysOnTop })
      setSettings(saved)
    } catch (error) {
      console.warn('Failed to toggle alwaysOnTop:', error)
    }
  }, [settings])

  const toggleMessengerView = useCallback(async () => {
    if (!settings) return
    const nextView = (settings.messengerView ?? 'tabs') === 'tabs' ? 'feed' : 'tabs'
    try {
      const saved = await window.widgetApi.settings.save({ messengerView: nextView })
      setSettings(saved)
    } catch (error) {
      console.warn('Failed to toggle messengerView:', error)
    }
  }, [settings])

  const toggleHiddenMessenger = useCallback(
    async (id: WebServiceId) => {
      if (!settings) return
      const current = settings.hiddenMessengers ?? []
      const next = current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id]
      try {
        const saved = await window.widgetApi.settings.save({ hiddenMessengers: next })
        setSettings(saved)
      } catch (error) {
        console.warn('Failed to toggle hidden messenger:', error)
      }
    },
    [settings]
  )

  const showAllMessengers = useCallback(async () => {
    if (!settings) return
    try {
      const saved = await window.widgetApi.settings.save({ hiddenMessengers: [] })
      setSettings(saved)
    } catch (error) {
      console.warn('Failed to show all messengers:', error)
    }
  }, [settings])

  const selectNewsGroup = useCallback(async (groupId: string | null) => {
    try {
      const saved = await window.widgetApi.settings.save({ activeNewsGroupId: groupId })
      setSettings(saved)
    } catch (error) {
      console.warn('Failed to select news group:', error)
    }
  }, [])

  const toggleDndManual = useCallback(async (enabled: boolean) => {
    try {
      const status = await window.widgetApi.dnd.setManual(enabled)
      setDndStatus(status)
    } catch (error) {
      console.warn('Failed to toggle DND:', error)
    }
  }, [])

  const startDndTimer = useCallback(async (preset: '1h' | 'morning') => {
    try {
      const status = await window.widgetApi.dnd.startTimer(preset)
      setDndStatus(status)
    } catch (error) {
      console.warn('Failed to start DND timer:', error)
    }
  }, [])

  const clearDndTimer = useCallback(async () => {
    try {
      const status = await window.widgetApi.dnd.clearTimer()
      setDndStatus(status)
    } catch (error) {
      console.warn('Failed to clear DND timer:', error)
    }
  }, [])

  const installUpdate = useCallback(async () => {
    if (!updateInfo || updating || updateProgress?.active) return
    if (!updateInfo.downloadUrl) {
      void window.widgetApi.app.openExternal(updateInfo.releaseUrl)
      return
    }
    setUpdating(true)
    setUpdateError(null)
    try {
      await window.widgetApi.app.installUpdate(updateInfo.downloadUrl)
    } catch (error) {
      setUpdating(false)
      setUpdateError(formatIpcError(error, 'Не удалось установить обновление'))
    }
  }, [updateInfo, updateProgress?.active, updating])

  const dismissLastUpdateError = useCallback(() => {
    setLastUpdateError(null)
    void window.widgetApi.app.dismissLastUpdateStatus().catch(() => undefined)
  }, [])

  const hideSection = useCallback(
    async (section: WidgetSection) => {
      if (!settings) return
      try {
        const saved = await window.widgetApi.settings.save({
          windowHeight: null,
          hiddenSections: [...new Set([...(settings.hiddenSections ?? []), section])]
        })
        setSettings(saved)
      } catch (error) {
        console.warn('Failed to hide widget section:', error)
      }
    },
    [settings]
  )

  const showSection = useCallback(
    async (section: WidgetSection) => {
      if (!settings) return
      const currentOrder = settings.sectionOrder ?? [...WIDGET_SECTIONS]
      const nextOrder = [...currentOrder.filter((value) => value !== section), section]
      try {
        const saved = await window.widgetApi.settings.save({
          windowHeight: null,
          hiddenSections: (settings.hiddenSections ?? []).filter((value) => value !== section),
          sectionOrder: nextOrder
        })
        setSettings(saved)
      } catch (error) {
        console.warn('Failed to show widget section:', error)
      }
    },
    [settings]
  )

  const detachSection = useCallback(async (section: WidgetSection) => {
    try {
      const saved = await window.widgetApi.window.detachSection(section)
      setSettings(saved)
    } catch (error) {
      console.warn('Failed to detach widget section:', error)
    }
  }, [])

  const attachSection = useCallback(async (section: WidgetSection) => {
    try {
      const saved = await window.widgetApi.window.attachSection(section)
      setSettings(saved)
    } catch (error) {
      console.warn('Failed to attach widget section:', error)
    }
  }, [])

  const reorderSections = useCallback(
    async (from: WidgetSection, to: WidgetSection) => {
      if (!settings || from === to) return
      const current = settings.sectionOrder ?? [...WIDGET_SECTIONS]
      const next = current.filter((section) => section !== from)
      const target = next.indexOf(to)
      next.splice(target < 0 ? next.length : target, 0, from)
      try {
        const saved = await window.widgetApi.settings.save({ sectionOrder: next })
        setSettings(saved)
      } catch (error) {
        console.warn('Failed to reorder widget sections:', error)
      }
    },
    [settings]
  )

  const measureAndResize = useCallback(() => {
    if (!hasBridge || isResizingRef.current) return
    const force = settingsOpen || horoscopeOpen || whatsNewOpen || onboardingOpen
    let targetHeight: number
    if (force) {
      targetHeight = detachedSection ? 560 : WINDOW_HEIGHT
    } else {
      const content = contentRef.current
      const main = mainRef.current
      if (!content || !main) return
      const mainStyle = window.getComputedStyle(main)
      const padding =
        (Number.parseFloat(mainStyle.paddingTop) || 0) +
        (Number.parseFloat(mainStyle.paddingBottom) || 0)
      targetHeight =
        (headerRef.current?.offsetHeight ?? 0) +
        (footerRef.current?.offsetHeight ?? 0) +
        (dockRef.current?.offsetHeight ?? 0) +
        content.offsetHeight +
        padding
    }
    if (
      lastSentForceRef.current === force &&
      lastSentHeightRef.current !== null &&
      Math.abs(lastSentHeightRef.current - targetHeight) < 2
    ) {
      return
    }
    lastSentForceRef.current = force
    lastSentHeightRef.current = targetHeight
    void window.widgetApi.window.setContentHeight(targetHeight, force)
  }, [detachedSection, horoscopeOpen, onboardingOpen, settingsOpen, whatsNewOpen])

  useLayoutEffect(() => {
    if (!settings || !hasBridge) return
    let frame = 0
    const schedule = (): void => {
      window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(measureAndResize)
    }
    schedule()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(schedule)
    if (headerRef.current) observer.observe(headerRef.current)
    if (contentRef.current) observer.observe(contentRef.current)
    if (dockRef.current) observer.observe(dockRef.current)
    return () => {
      window.cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [
    horoscopeOpen,
    measureAndResize,
    onboardingOpen,
    settings,
    settings?.uiScale,
    settingsOpen,
    whatsNewOpen
  ])

  if (!hasBridge) {
    return (
      <div className="widget-shell items-center justify-center p-6">
        <div className="max-w-[280px] text-center">
          <TriangleAlert size={24} className="mx-auto text-amber-300" />
          <h1 className="mt-3 text-sm font-semibold text-white">Нужен Electron</h1>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
            Этот интерфейс использует защищённый preload-мост. Запустите приложение командой
            <span className="mx-1 rounded bg-white/10 px-1 py-0.5 font-mono text-[10px]">
              npm run dev
            </span>
            , а не в обычном браузере.
          </p>
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="widget-shell items-center justify-center p-6">
        <div className="max-w-[290px] text-center">
          <TriangleAlert size={24} className="mx-auto text-rose-300" />
          <h1 className="mt-3 text-sm font-semibold text-white">Ошибка запуска</h1>
          <p className="mt-1.5 break-words text-[10.5px] leading-relaxed text-slate-400">
            {loadError}
          </p>
          <button
            type="button"
            onClick={() => setReloadToken((value) => value + 1)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-3 py-1.5 text-[10px] text-cyan-100 transition hover:bg-cyan-300/15"
          >
            <RefreshCw size={11} />
            Повторить
          </button>
        </div>
      </div>
    )
  }

  if (!settings) {
    return (
      <div className="widget-shell items-center justify-center">
        <div className="animate-fade-in flex flex-col items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-2xl border border-cyan-300/20 bg-cyan-300/[0.08]">
            <Activity size={20} className="animate-soft-pulse text-cyan-200" />
          </div>
          <div className="text-center">
            <p className="text-[12px] font-medium text-slate-200">Pulse Overlay</p>
            <p className="mt-0.5 text-[9px] text-slate-600">загружаю настройки…</p>
          </div>
        </div>
      </div>
    )
  }

  const activeAccent = previewAccent ?? settings.accentTheme ?? 'cyan'

  const renderSection = (section: WidgetSection, isDetachedWindow = false): JSX.Element | null => {
    const commonProps = isDetachedWindow
      ? {
          detached: true,
          onAttach: () => void attachSection(section)
        }
      : {
          detached: false,
          onDetach: () => void detachSection(section),
          onHide: () => void hideSection(section)
        }

    switch (section) {
      case 'messengers':
        return (
          <MessengerWidget
            source={settings.messengerSource}
            view={settings.messengerView ?? 'tabs'}
            limit={
              (settings.messengerView ?? 'tabs') === 'feed'
                ? (settings.messengerFeedLimit ?? DEFAULT_MESSENGER_FEED_LIMIT)
                : (settings.messengerTabLimit ?? DEFAULT_MESSENGER_TAB_LIMIT)
            }
            hiddenMessengers={settings.hiddenMessengers}
            dndActive={dndStatus.active}
            onToggleView={() => void toggleMessengerView()}
            onToggleMessenger={(id) => void toggleHiddenMessenger(id)}
            onShowAllMessengers={() => void showAllMessengers()}
            onOpenSettings={openSettings}
            {...commonProps}
          />
        )
      case 'media':
        return <MediaWidget {...commonProps} />
      case 'timer':
        return <TimerWidget controller={pomodoro} {...commonProps} />
      case 'news':
        return (
          <NewsWidget
            feeds={settings.rssFeeds}
            groups={settings.newsGroups ?? []}
            activeGroupId={settings.activeNewsGroupId ?? null}
            onSelectGroup={(groupId) => void selectNewsGroup(groupId)}
            limit={settings.newsLimit}
            refreshSec={settings.newsRefreshSec}
            priorities={settings.newsFeedPriorities}
            dndActive={dndStatus.active}
            {...commonProps}
          />
        )
      case 'weather':
        return <WeatherWidget location={settings.weatherLocation} {...commonProps} />
      case 'traffic':
        return <TrafficWidget location={settings.trafficLocation} {...commonProps} />
      case 'horoscope':
        return (
          <HoroscopeWidget
            sign={settings.zodiacSign}
            onSelectSign={changeZodiacSign}
            onModalChange={setHoroscopeOpen}
            {...commonProps}
          />
        )
      default:
        return null
    }
  }

  if (detachedSection) {
    return (
      <div
        className="widget-shell"
        data-accent={activeAccent}
        onMouseEnter={() => {
          void window.widgetApi.window.setHoverOpacity(true)
        }}
        onMouseLeave={() => {
          void window.widgetApi.window.setHoverOpacity(false)
        }}
      >
        <ResizeHandles
          minWidth={MIN_DETACHED_WIDTH}
          maxWidth={MAX_WINDOW_WIDTH}
          minHeight={MIN_DETACHED_HEIGHT}
          maxHeight={MAX_WINDOW_HEIGHT}
          onResizeStateChange={(resizing) => {
            isResizingRef.current = resizing
          }}
        />
        <div
          ref={headerRef}
          className="drag-region relative z-10 flex h-3.5 shrink-0 cursor-grab items-center justify-center pt-1"
          title={`Перетащите окно «${SECTION_LABELS[detachedSection]}»`}
        >
          <span className="h-1 w-9 rounded-full bg-white/15" />
        </div>
        <main
          ref={mainRef}
          className="widget-scroll relative z-10 min-h-0 flex-1 overflow-y-auto px-2.5 pb-2.5 pt-0.5"
        >
          <div ref={contentRef}>{renderSection(detachedSection, true)}</div>
        </main>
      </div>
    )
  }

  const hiddenSections = settings.hiddenSections ?? []
  const sectionOrder = (settings.sectionOrder ?? [...WIDGET_SECTIONS]).filter((section) =>
    WIDGET_SECTIONS.includes(section)
  )
  const detachedOrder = sectionOrder.filter(
    (section) =>
      !hiddenSections.includes(section) && Boolean(settings.detachedWindows?.[section]?.detached)
  )
  const visibleSections = sectionOrder.filter(
    (section) => !hiddenSections.includes(section) && !detachedOrder.includes(section)
  )
  const hiddenOrder = sectionOrder.filter((section) => hiddenSections.includes(section))
  const noInlineSections = visibleSections.length === 0

  return (
    <div
      className="widget-shell"
      data-accent={activeAccent}
      onMouseEnter={() => {
        void window.widgetApi.window.setHoverOpacity(true)
      }}
      onMouseLeave={() => {
        void window.widgetApi.window.setHoverOpacity(false)
      }}
    >
      <ResizeHandles
        minWidth={MIN_WINDOW_WIDTH}
        maxWidth={MAX_WINDOW_WIDTH}
        minHeight={MIN_WINDOW_HEIGHT}
        maxHeight={MAX_WINDOW_HEIGHT}
        onResizeStateChange={(resizing) => {
          isResizingRef.current = resizing
        }}
      />
      <div ref={headerRef} className="relative z-10 shrink-0">
        <Header
          alwaysOnTop={settings.alwaysOnTop}
          onToggleAlwaysOnTop={() => void toggleAlwaysOnTop()}
          onOpenSettings={openSettings}
          dndStatus={dndStatus}
          dndMenuOpen={dndMenuOpen}
          onToggleDndMenu={() => {
            setDndMenuOpen((prev) => !prev)
          }}
          pomodoro={pomodoro}
          timerVisible={visibleSections.includes('timer')}
          onToggleTimerSection={() => {
            setDndMenuOpen(false)
            pomodoro.clearFinishedFlag()
            if (detachedOrder.includes('timer')) {
              void attachSection('timer')
            } else if (hiddenSections.includes('timer')) {
              void showSection('timer')
            } else {
              void hideSection('timer')
            }
          }}
        />
        {lastUpdateError ? (
          <div className="border-b border-rose-300/25 bg-rose-500/15 px-3.5 py-1.5 text-[10px] text-rose-100">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium text-rose-100">Ошибка прошлого обновления</p>
                <p className="mt-0.5 break-words text-[9px] leading-snug text-rose-200/90">
                  {lastUpdateError.message}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    void window.widgetApi.app.openUpdateLog().catch(() => undefined)
                  }}
                  className="inline-flex items-center rounded-md border border-rose-300/35 bg-rose-300/15 px-2 py-0.5 text-[9px] font-medium text-rose-100 transition hover:bg-rose-300/25"
                >
                  Открыть лог
                </button>
                <button
                  type="button"
                  onClick={dismissLastUpdateError}
                  className="flex size-5 items-center justify-center rounded text-rose-200/70 transition hover:bg-white/10 hover:text-white"
                  aria-label="Скрыть ошибку обновления"
                >
                  <X size={11} />
                </button>
              </div>
            </div>
          </div>
        ) : null}
        {updateInfo?.available && !updateDismissed ? (
          <div className="border-b border-cyan-300/20 bg-cyan-400/10 px-3.5 py-1.5 text-[10px] text-cyan-100">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">
                {updating || updateProgress?.active ? (
                  updateProgress?.message || 'Скачиваю и устанавливаю обновление…'
                ) : (
                  <>
                    Доступно обновление{' '}
                    <span className="font-mono font-semibold">v{updateInfo.latestVersion}</span>
                  </>
                )}
              </span>
              <div className="flex shrink-0 items-center gap-1">
                {updateError ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        void window.widgetApi.app.openUpdateLog().catch(() => undefined)
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/10 px-2 py-0.5 text-[9px] font-medium text-slate-100 transition hover:bg-white/15"
                    >
                      Открыть лог
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void window.widgetApi.app.openExternal(updateInfo.releaseUrl)
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-amber-300/35 bg-amber-300/15 px-2 py-0.5 text-[9.5px] font-medium text-amber-100 transition hover:bg-amber-300/25"
                    >
                      Открыть релиз
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={updating || Boolean(updateProgress?.active)}
                    onClick={() => void installUpdate()}
                    className="inline-flex items-center gap-1 rounded-md border border-cyan-300/30 bg-cyan-300/15 px-2 py-0.5 text-[9.5px] font-medium text-cyan-100 transition hover:bg-cyan-300/25 disabled:opacity-60"
                  >
                    {updating || updateProgress?.active ? (
                      <RefreshCw size={10} className="animate-spin" />
                    ) : (
                      <Download size={10} />
                    )}
                    {updating || updateProgress?.active
                      ? updateProgress?.percent !== null && updateProgress?.percent !== undefined
                        ? `${updateProgress.percent}%`
                        : 'Обновляю…'
                      : 'Скачать'}
                  </button>
                )}
                {!updating && !updateProgress?.active ? (
                  <button
                    type="button"
                    onClick={() => setUpdateDismissed(true)}
                    className="flex size-5 items-center justify-center rounded text-cyan-200/70 transition hover:bg-white/10 hover:text-white"
                    aria-label="Скрыть уведомление об обновлении"
                  >
                    <X size={11} />
                  </button>
                ) : null}
              </div>
            </div>
            {(updating || updateProgress?.active) &&
            updateProgress?.percent !== null &&
            updateProgress?.percent !== undefined ? (
              <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-cyan-300 transition-[width] duration-150"
                  style={{ width: `${Math.max(2, Math.min(100, updateProgress.percent))}%` }}
                />
              </div>
            ) : null}
            {updateError ? (
              <p className="mt-1 truncate text-[9px] text-amber-200/85" title={updateError}>
                {updateError}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      <main
        ref={mainRef}
        className="widget-scroll relative z-10 min-h-0 flex-1 overflow-y-auto px-3 py-1"
      >
        <div ref={contentRef} className="space-y-1">
          {visibleSections.map((section) => (
            <div
              key={section}
              data-section={section}
              draggable
              aria-grabbed={draggedSection === section}
              onMouseDownCapture={(event) => {
                const target = event.target as HTMLElement
                const blockDrag = Boolean(
                  target.closest('button, a, input, textarea, select, .no-section-drag')
                )
                event.currentTarget.draggable = !blockDrag
              }}
              onMouseUpCapture={(event) => {
                event.currentTarget.draggable = true
              }}
              onDragStart={(event) => {
                const target = event.target as HTMLElement
                if (target.closest('button, a, input, textarea, select, .no-section-drag')) {
                  event.preventDefault()
                  return
                }
                setDraggedSection(section)
                event.dataTransfer.effectAllowed = 'move'
                event.dataTransfer.setData('text/plain', section)
              }}
              onDragOver={(event) => {
                if (!draggedSection || draggedSection === section) return
                event.preventDefault()
                event.dataTransfer.dropEffect = 'move'
                setDragOverSection(section)
              }}
              onDrop={(event) => {
                event.preventDefault()
                if (draggedSection && draggedSection !== section) {
                  void reorderSections(draggedSection, section)
                }
                setDraggedSection(null)
                setDragOverSection(null)
              }}
              onDragEnd={() => {
                setDraggedSection(null)
                setDragOverSection(null)
              }}
              className={`group relative rounded-2xl transition ${
                draggedSection === section ? 'opacity-50' : ''
              } ${
                dragOverSection === section && draggedSection !== section
                  ? 'ring-1 ring-cyan-300/50'
                  : ''
              }`}
            >
              <span
                className="pointer-events-auto absolute left-1/2 top-0 z-20 flex h-3.5 w-7 -translate-x-1/2 -translate-y-1/2 cursor-grab items-center justify-center rounded-full border border-white/10 bg-[#0b111e] text-slate-700 opacity-40 transition group-hover:text-slate-400 group-hover:opacity-100"
                title="Перетащите, чтобы изменить порядок"
                aria-hidden="true"
              >
                <GripVertical size={9} />
              </span>
              {renderSection(section, false)}
            </div>
          ))}

          {noInlineSections ? (
            <section className="glass-card flex min-h-[190px] flex-col items-center justify-center px-5 py-4 text-center">
              {detachedOrder.length > 0 ? (
                <>
                  <p className="text-[12px] font-medium text-slate-200">
                    Все активные блоки вынесены в отдельные окна
                  </p>
                  <p className="mt-1.5 max-w-[260px] text-[10px] leading-relaxed text-slate-400">
                    Нажмите на блок ниже, чтобы вернуть его обратно в основное окно.
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
                    {detachedOrder.map((section) => (
                      <button
                        key={section}
                        type="button"
                        onClick={() => void attachSection(section)}
                        className="inline-flex items-center gap-1 rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-2.5 py-1 text-[9.5px] font-medium text-cyan-100 transition hover:bg-cyan-300/20"
                      >
                        <CornerDownLeft size={10} />
                        {SECTION_LABELS[section]}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <p className="text-[12px] font-medium text-slate-200">Все блоки скрыты</p>
                  <p className="mt-1.5 max-w-[260px] text-[10px] leading-relaxed text-slate-500">
                    Верните блоки иконками внизу или в настройках.
                  </p>
                  <button
                    type="button"
                    onClick={openSettings}
                    className="mt-3 rounded-lg border border-cyan-300/20 bg-cyan-300/[0.08] px-3 py-1.5 text-[10px] font-medium text-cyan-100 transition hover:bg-cyan-300/[0.14]"
                  >
                    Настроить блоки
                  </button>
                </>
              )}
            </section>
          ) : null}
        </div>
      </main>

      {detachedOrder.length > 0 || hiddenOrder.length > 0 ? (
        <div
          ref={dockRef}
          className="relative z-10 flex h-7 shrink-0 items-center justify-between gap-2 border-t border-white/[0.045] px-4"
        >
          {detachedOrder.length > 0 ? (
            <div className="flex items-center gap-1.5">
              <span className="mr-0.5 text-[9px] uppercase tracking-[0.12em] text-cyan-300/70">
                в окне
              </span>
              {detachedOrder.map((section) => {
                const Icon = SECTION_ICONS[section]
                return (
                  <button
                    key={section}
                    type="button"
                    onClick={() => void attachSection(section)}
                    title={`Вернуть в основное окно: ${SECTION_LABELS[section]}`}
                    aria-label={`Вернуть блок ${SECTION_LABELS[section]} в основное окно`}
                    className="flex size-5 items-center justify-center rounded-md border border-cyan-300/25 bg-cyan-300/[0.08] text-cyan-200 transition hover:border-cyan-300/45 hover:bg-cyan-300/[0.18] hover:text-white"
                  >
                    <Icon size={11} />
                  </button>
                )
              })}
            </div>
          ) : (
            <span />
          )}

          {hiddenOrder.length > 0 ? (
            <div className="flex items-center gap-1.5">
              <span className="mr-0.5 text-[9px] uppercase tracking-[0.12em] text-slate-500">
                скрыто
              </span>
              {hiddenOrder.map((section) => {
                const Icon = SECTION_ICONS[section]
                return (
                  <button
                    key={section}
                    type="button"
                    onClick={() => void showSection(section)}
                    title={`Показать: ${SECTION_LABELS[section]}`}
                    aria-label={`Показать блок ${SECTION_LABELS[section]}`}
                    className="flex size-5 items-center justify-center rounded-md border border-white/[0.07] bg-white/[0.025] text-slate-400 transition hover:border-cyan-300/25 hover:bg-cyan-300/[0.08] hover:text-cyan-200"
                  >
                    <Icon size={11} />
                  </button>
                )
              })}
            </div>
          ) : null}
        </div>
      ) : null}

      <footer
        ref={footerRef}
        className="relative z-10 flex h-5 shrink-0 items-center justify-between border-t border-white/[0.055] px-4 text-[9.5px] text-slate-400"
      >
        <span className="flex items-center gap-1.5">
          <span
            className={`size-1 rounded-full ${
              dndStatus.active
                ? 'bg-amber-300 shadow-[0_0_6px_rgba(252,211,77,0.6)]'
                : 'bg-emerald-300/80 shadow-[0_0_6px_rgba(110,231,183,0.5)]'
            }`}
          />
          {settings.alwaysOnTop ? 'always on top' : 'windowed'}
          <span className="text-slate-600">·</span>
          <span>{dndStatus.active ? 'не беспокоить' : 'local-first'}</span>
        </span>
        <span className="font-mono tracking-wide text-slate-400">{formatHotkey(HOTKEY)}</span>
      </footer>

      {dndMenuOpen ? (
        <DndModal
          dndStatus={dndStatus}
          onToggleManual={(enabled) => void toggleDndManual(enabled)}
          onStartTimer={(preset) => void startDndTimer(preset)}
          onClearTimer={() => void clearDndTimer()}
          onOpenSettings={openSettings}
          onClose={() => setDndMenuOpen(false)}
        />
      ) : null}

      {settingsOpen ? (
        <SettingsModal
          settings={settings}
          onPreviewAccent={setPreviewAccent}
          onOpenOnboarding={() => {
            setPreviewAccent(null)
            setSettingsOpen(false)
            setOnboardingOpen(true)
          }}
          onClose={() => {
            setPreviewAccent(null)
            setSettingsOpen(false)
          }}
          onSaved={(next) => {
            setPreviewAccent(null)
            onSaved(next)
          }}
        />
      ) : null}

      {onboardingOpen ? (
        <OnboardingModal
          settings={settings}
          onCompleted={(saved) => {
            setSettings(saved)
            setOnboardingOpen(false)
          }}
          onClose={() => setOnboardingOpen(false)}
        />
      ) : null}

      {whatsNewOpen ? <WhatsNewModal onClose={() => setWhatsNewOpen(false)} /> : null}
    </div>
  )
}
