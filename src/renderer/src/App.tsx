import { useCallback, useEffect, useState } from 'react'
import type { JSX } from 'react'
import { Activity, RefreshCw, TriangleAlert } from 'lucide-react'
import type { Settings, WidgetSection, ZodiacSign } from '../../shared/types'
import { WIDGET_SECTIONS } from '../../shared/types'
import { HOTKEY } from '../../shared/defaults'
import { Header } from './components/Header'
import { HoroscopeWidget } from './components/HoroscopeWidget'
import { MessengerWidget } from './components/MessengerWidget'
import { NewsWidget } from './components/NewsWidget'
import { WeatherWidget } from './components/WeatherWidget'
import { SettingsModal } from './components/SettingsModal'
import { formatClock, formatHotkey } from './utils/format'

const hasBridge = typeof window !== 'undefined' && typeof window.widgetApi !== 'undefined'

export default function App(): JSX.Element {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [clock, setClock] = useState(() => formatClock())
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    const timer = window.setInterval(() => setClock(formatClock()), 15_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!hasBridge) return
    let alive = true
    setLoadError(null)
    window.widgetApi.settings
      .get()
      .then((value) => {
        if (alive) setSettings(value)
      })
      .catch((error: unknown) => {
        if (!alive) return
        setLoadError(
          error instanceof Error
            ? error.message.replace(/^Error invoking remote method '[^']+':\s*/i, '')
            : 'Не удалось загрузить настройки'
        )
      })
    return () => {
      alive = false
    }
  }, [reloadToken])

  useEffect(() => {
    if (!hasBridge) return
    return window.widgetApi.events.onOpenSettings(() => setSettingsOpen(true))
  }, [])

  const openSettings = useCallback(() => {
    if (settings) setSettingsOpen(true)
  }, [settings])

  const onSaved = useCallback((next: Settings) => {
    setSettings(next)
  }, [])

  const changeZodiacSign = useCallback(async (sign: ZodiacSign) => {
    const saved = await window.widgetApi.settings.save({ zodiacSign: sign })
    setSettings(saved)
  }, [])

  const hideSection = useCallback(
    async (section: WidgetSection) => {
      if (!settings) return
      try {
        const saved = await window.widgetApi.settings.save({
          hiddenSections: [...new Set([...(settings.hiddenSections ?? []), section])]
        })
        setSettings(saved)
      } catch (error) {
        console.warn('Failed to hide widget section:', error)
      }
    },
    [settings]
  )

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

  const hiddenSections = settings.hiddenSections ?? []
  const allSectionsHidden = WIDGET_SECTIONS.every((section) =>
    hiddenSections.includes(section)
  )

  return (
    <div
      className="widget-shell"
      onMouseEnter={() => {
        void window.widgetApi.window.setHoverOpacity(true)
      }}
      onMouseLeave={() => {
        void window.widgetApi.window.setHoverOpacity(false)
      }}
    >
      <Header clock={clock} alwaysOnTop={settings.alwaysOnTop} onOpenSettings={openSettings} />

      <main className="widget-scroll relative z-10 min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-1">
        {!hiddenSections.includes('messengers') ? (
          <MessengerWidget
            source={settings.messengerSource}
            hiddenMessengers={settings.hiddenMessengers}
            onOpenSettings={openSettings}
            onHide={() => void hideSection('messengers')}
          />
        ) : null}
        {!hiddenSections.includes('news') ? (
          <NewsWidget feeds={settings.rssFeeds} onHide={() => void hideSection('news')} />
        ) : null}
        {!hiddenSections.includes('weather') ? (
          <WeatherWidget
            location={settings.weatherLocation}
            onHide={() => void hideSection('weather')}
          />
        ) : null}
        {!hiddenSections.includes('horoscope') ? (
          <HoroscopeWidget
            sign={settings.zodiacSign}
            onSelectSign={changeZodiacSign}
            onHide={() => void hideSection('horoscope')}
          />
        ) : null}

        {allSectionsHidden ? (
          <section className="glass-card flex min-h-[220px] flex-col items-center justify-center px-5 text-center">
            <p className="text-[12px] font-medium text-slate-200">Все блоки скрыты</p>
            <p className="mt-1.5 max-w-[260px] text-[10px] leading-relaxed text-slate-500">
              Мессенджеры, новости, погоду и гороскоп можно вернуть в настройках.
            </p>
            <button
              type="button"
              onClick={openSettings}
              className="mt-3 rounded-lg border border-cyan-300/20 bg-cyan-300/[0.08] px-3 py-1.5 text-[10px] font-medium text-cyan-100 transition hover:bg-cyan-300/[0.14]"
            >
              Настроить блоки
            </button>
          </section>
        ) : null}
      </main>

      <footer className="relative z-10 flex h-5 shrink-0 items-center justify-between border-t border-white/[0.055] px-4 text-[8px] text-slate-600">
        <span className="flex items-center gap-1.5">
          <span className="size-1 rounded-full bg-emerald-300/80 shadow-[0_0_6px_rgba(110,231,183,0.5)]" />
          {settings.alwaysOnTop ? 'always on top' : 'windowed'}
          <span className="text-slate-700">·</span>
          <span>local-first</span>
        </span>
        <span className="font-mono tracking-wide text-slate-500">{formatHotkey(HOTKEY)}</span>
      </footer>

      {settingsOpen ? (
        <SettingsModal
          settings={settings}
          onClose={() => setSettingsOpen(false)}
          onSaved={onSaved}
        />
      ) : null}
    </div>
  )
}
