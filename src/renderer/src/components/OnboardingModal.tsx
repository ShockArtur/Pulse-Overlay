import { useEffect, useState } from 'react'
import type { JSX } from 'react'
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  MapPin,
  MessagesSquare,
  Newspaper,
  Plus,
  Search,
  X
} from 'lucide-react'
import type {
  MessengerSource,
  Settings,
  TrafficLocation,
  WeatherCity,
  WeatherLocation,
  WebServiceId
} from '../../../shared/types'
import { WEB_SERVICES } from '../../../shared/types'
import {
  DEFAULT_RSS_FEEDS,
  RELEASE_NOTES,
  WEB_SERVICE_META
} from '../../../shared/defaults'
import { formatIpcError } from '../utils/format'

interface OnboardingModalProps {
  settings: Settings
  onCompleted: (saved: Settings) => void
  onClose: () => void
}

const PRESET_CITIES: Array<{ weather: WeatherLocation; traffic: TrafficLocation }> = [
  {
    weather: { name: 'Москва', latitude: 55.7558, longitude: 37.6173, country: 'Россия', admin1: 'Москва', timezone: 'Europe/Moscow' },
    traffic: { name: 'Москва', regionId: 213, subtitle: 'Москва и Московская область', latitude: 55.7558, longitude: 37.6173 }
  },
  {
    weather: { name: 'Санкт-Петербург', latitude: 59.9343, longitude: 30.3351, country: 'Россия', admin1: 'Санкт-Петербург', timezone: 'Europe/Moscow' },
    traffic: { name: 'Санкт-Петербург', regionId: 2, subtitle: 'Санкт-Петербург', latitude: 59.9343, longitude: 30.3351 }
  },
  {
    weather: { name: 'Екатеринбург', latitude: 56.8389, longitude: 60.6057, country: 'Россия', admin1: 'Свердловская область', timezone: 'Asia/Yekaterinburg' },
    traffic: { name: 'Екатеринбург', regionId: 54, subtitle: 'Свердловская область', latitude: 56.8389, longitude: 60.6057 }
  },
  {
    weather: { name: 'Казань', latitude: 55.7961, longitude: 49.1064, country: 'Россия', admin1: 'Татарстан', timezone: 'Europe/Moscow' },
    traffic: { name: 'Казань', regionId: 43, subtitle: 'Республика Татарстан', latitude: 55.7961, longitude: 49.1064 }
  },
  {
    weather: { name: 'Новосибирск', latitude: 55.0084, longitude: 82.9357, country: 'Россия', admin1: 'Новосибирская область', timezone: 'Asia/Novosibirsk' },
    traffic: { name: 'Новосибирск', regionId: 65, subtitle: 'Новосибирская область', latitude: 55.0084, longitude: 82.9357 }
  }
]

const SUGGESTED_FEEDS: Array<{ url: string; label: string }> = [
  { url: 'https://t.me/if_market_news', label: 'Market News (@if_market_news)' },
  { url: 'https://t.me/bbbreaking', label: 'Раньше всех. Ну почти (@bbbreaking)' },
  { url: 'https://habr.com/ru/rss/news/?fl=ru', label: 'Хабр · Новости' },
  { url: 'https://www.kommersant.ru/RSS/news.xml', label: 'Коммерсантъ · Лента' },
  { url: 'https://www.theguardian.com/world/rss', label: 'The Guardian · World' }
]

const SOURCE_CARDS: Array<{ id: MessengerSource; title: string; hint: string }> = [
  { id: 'web', title: 'Web-сессии', hint: 'Встроенные окна MAX, Telegram, VK, WhatsApp' },
  { id: 'system', title: 'Уведомления Windows', hint: 'Перехват тостов из приложений на ПК' },
  { id: 'demo', title: 'Демо-режим', hint: 'Примеры сообщений для знакомства' }
]

export function OnboardingModal({
  settings,
  onCompleted,
  onClose
}: OnboardingModalProps): JSX.Element {
  const [step, setStep] = useState<0 | 1 | 2>(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [source, setSource] = useState<MessengerSource>(
    settings.messengerSource === 'matrix' ? 'web' : settings.messengerSource
  )
  const [selectedMessengers, setSelectedMessengers] = useState<WebServiceId[]>(() =>
    WEB_SERVICES.filter((id) => !(settings.hiddenMessengers ?? []).includes(id))
  )

  const [weatherLocation, setWeatherLocation] = useState<WeatherLocation>(settings.weatherLocation)
  const [trafficLocation, setTrafficLocation] = useState<TrafficLocation>(settings.trafficLocation)
  const [cityQuery, setCityQuery] = useState('')
  const [cityResults, setCityResults] = useState<WeatherCity[]>([])
  const [citySearching, setCitySearching] = useState(false)

  const [selectedFeeds, setSelectedFeeds] = useState<string[]>(() =>
    settings.rssFeeds.length > 0 ? [...settings.rssFeeds] : [...DEFAULT_RSS_FEEDS]
  )
  const [customFeedUrl, setCustomFeedUrl] = useState('')
  const [discoveringFeed, setDiscoveringFeed] = useState(false)
  const [feedError, setFeedError] = useState<string | null>(null)

  useEffect(() => {
    const query = cityQuery.trim()
    if (query.length < 2) {
      setCityResults([])
      setCitySearching(false)
      return
    }
    let alive = true
    setCitySearching(true)
    const timer = window.setTimeout(() => {
      window.widgetApi.weather
        .searchCities(query)
        .then((results) => {
          if (!alive) return
          setCityResults(results)
          setCitySearching(false)
        })
        .catch(() => {
          if (!alive) return
          setCityResults([])
          setCitySearching(false)
        })
    }, 300)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [cityQuery])

  const toggleMessenger = (id: WebServiceId): void => {
    setSelectedMessengers((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((item) => item !== id)
          : prev
        : [...prev, id]
    )
  }

  const selectWeatherCity = async (city: WeatherCity): Promise<void> => {
    const nextWeather: WeatherLocation = {
      name: city.name,
      latitude: city.latitude,
      longitude: city.longitude,
      ...(city.country ? { country: city.country } : {}),
      ...(city.admin1 ? { admin1: city.admin1 } : {}),
      ...(city.timezone ? { timezone: city.timezone } : {})
    }
    setWeatherLocation(nextWeather)
    setCityQuery('')
    setCityResults([])
    try {
      const matches = await window.widgetApi.traffic.searchCities(city.name)
      if (matches.length > 0) {
        const best = matches[0]
        setTrafficLocation({
          name: best.name,
          regionId: best.id,
          ...(best.subtitle ? { subtitle: best.subtitle } : {}),
          ...(best.latitude !== undefined ? { latitude: best.latitude } : {}),
          ...(best.longitude !== undefined ? { longitude: best.longitude } : {})
        })
      }
    } catch {
      // Traffic city stays as-is if search fails.
    }
  }

  const toggleFeed = (url: string): void => {
    setFeedError(null)
    setSelectedFeeds((prev) =>
      prev.includes(url) ? prev.filter((item) => item !== url) : [...prev, url]
    )
  }

  const addCustomFeed = async (): Promise<void> => {
    const trimmed = customFeedUrl.trim()
    if (!trimmed || discoveringFeed) return
    setDiscoveringFeed(true)
    setFeedError(null)
    try {
      const discovered = await window.widgetApi.news.discover(trimmed)
      setSelectedFeeds((prev) =>
        prev.includes(discovered.url) ? prev : [...prev, discovered.url]
      )
      setCustomFeedUrl('')
    } catch (err) {
      setFeedError(formatIpcError(err, 'Не удалось найти RSS-ленту или канал'))
    } finally {
      setDiscoveringFeed(false)
    }
  }

  const skip = async (): Promise<void> => {
    if (saving) return
    setSaving(true)
    try {
      const saved = await window.widgetApi.settings.save({
        onboardingCompleted: true,
        seenAppVersion: RELEASE_NOTES.version
      })
      onCompleted(saved)
    } catch {
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const finish = async (): Promise<void> => {
    if (saving) return
    if (selectedFeeds.length === 0) {
      setFeedError('Выберите хотя бы один источник новостей')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const hiddenMessengers = WEB_SERVICES.filter((id) => !selectedMessengers.includes(id))
      const saved = await window.widgetApi.settings.save({
        messengerSource: source,
        hiddenMessengers,
        weatherLocation,
        trafficLocation,
        rssFeeds: selectedFeeds,
        onboardingCompleted: true,
        seenAppVersion: RELEASE_NOTES.version
      })
      onCompleted(saved)
    } catch (saveError) {
      setError(formatIpcError(saveError, 'Не удалось сохранить настройки'))
    } finally {
      setSaving(false)
    }
  }

  const stepTitles = [
    'Шаг 1 · Мессенджеры',
    'Шаг 2 · Город (Погода и Пробки)',
    'Шаг 3 · Ленты новостей'
  ]

  return (
    <div className="animate-fade-in absolute inset-0 z-[96] flex items-center justify-center bg-[#04070d]/75 p-2.5 backdrop-blur-[6px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-title"
        className="settings-panel animate-rise-in flex max-h-full w-full flex-col overflow-hidden rounded-2xl border border-white/12 text-slate-100 shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-cyan-300/25 bg-gradient-to-br from-cyan-400/25 to-violet-500/20">
              <Activity size={16} className="text-cyan-200" strokeWidth={2.2} />
            </div>
            <div>
              <h2 id="onboarding-title" className="text-[13.5px] font-semibold text-white">
                Быстрая настройка Pulse
              </h2>
              <p className="mt-0.5 text-[9.5px] text-cyan-200/80">{stepTitles[step]}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void skip()}
            disabled={saving}
            className="flex size-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/[0.07] hover:text-white disabled:opacity-40"
            title="Пропустить настройку"
            aria-label="Закрыть мастер"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex shrink-0 gap-1 px-4 pt-2.5">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className={`h-1 flex-1 rounded-full transition ${
                idx <= step ? 'bg-cyan-300/80' : 'bg-white/10'
              }`}
            />
          ))}
        </div>

        <div className="widget-scroll min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
          {step === 0 ? (
            <>
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                  <MessagesSquare size={12} />
                  Источник сообщений
                </p>
                <div className="space-y-1.5">
                  {SOURCE_CARDS.map((card) => {
                    const active = source === card.id
                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => setSource(card.id)}
                        className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition ${
                          active
                            ? 'border-cyan-300/35 bg-cyan-300/10 text-cyan-50'
                            : 'border-white/[0.07] bg-white/[0.02] text-slate-300 hover:bg-white/[0.05]'
                        }`}
                      >
                        <span
                          className={`size-2 shrink-0 rounded-full ${
                            active ? 'bg-cyan-300' : 'bg-white/15'
                          }`}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[11px] font-medium">{card.title}</span>
                          <span className="block text-[9px] text-slate-400">{card.hint}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                  Какие мессенджеры показывать
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {WEB_SERVICES.map((id) => {
                    const active = selectedMessengers.includes(id)
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => toggleMessenger(id)}
                        className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[10.5px] transition ${
                          active
                            ? 'border-emerald-300/30 bg-emerald-300/10 text-emerald-100'
                            : 'border-white/[0.06] bg-white/[0.015] text-slate-500'
                        }`}
                      >
                        <span
                          className={`size-2 rounded-full ${
                            active ? 'bg-emerald-300' : 'bg-slate-700'
                          }`}
                        />
                        <span>{WEB_SERVICE_META[id].name}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </>
          ) : null}

          {step === 1 ? (
            <>
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-2.5">
                <div className="flex items-start gap-2">
                  <MapPin size={14} className="mt-0.5 shrink-0 text-cyan-300" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-white">{weatherLocation.name}</p>
                    <p className="text-[9px] text-slate-400">
                      Пробки: {trafficLocation.name}
                    </p>
                  </div>
                </div>

                <div className="relative mt-2">
                  <Search
                    size={12}
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500"
                  />
                  <input
                    type="search"
                    value={cityQuery}
                    onChange={(event) => setCityQuery(event.target.value)}
                    placeholder="Введите город…"
                    className="w-full rounded-lg border border-white/10 bg-black/25 py-1.5 pl-7 pr-8 text-[10.5px] text-slate-200 outline-none placeholder:text-slate-600 focus:border-cyan-300/35"
                  />
                  {citySearching ? (
                    <Loader2
                      size={12}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 animate-spin text-cyan-300"
                    />
                  ) : null}
                </div>

                {cityResults.length > 0 ? (
                  <div className="mt-1.5 max-h-32 overflow-y-auto rounded-lg border border-white/[0.08] bg-[#0b111e]">
                    {cityResults.map((city) => (
                      <button
                        key={city.id}
                        type="button"
                        onClick={() => void selectWeatherCity(city)}
                        className="flex w-full items-center justify-between gap-2 border-b border-white/[0.04] px-2.5 py-1.5 text-left text-[10px] text-slate-200 last:border-0 hover:bg-white/[0.06]"
                      >
                        <span className="truncate">
                          {city.name}
                          {city.admin1 ? ` · ${city.admin1}` : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              <div>
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                  Популярные города
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_CITIES.map((preset) => {
                    const active = weatherLocation.name === preset.weather.name
                    return (
                      <button
                        key={preset.weather.name}
                        type="button"
                        onClick={() => {
                          setWeatherLocation(preset.weather)
                          setTrafficLocation(preset.traffic)
                        }}
                        className={`rounded-lg border px-2.5 py-1 text-[10px] transition ${
                          active
                            ? 'border-cyan-300/35 bg-cyan-300/15 text-cyan-100'
                            : 'border-white/[0.07] bg-white/[0.025] text-slate-300 hover:bg-white/[0.06]'
                        }`}
                      >
                        {preset.weather.name}
                      </button>
                    )
                  })}
                </div>
              </div>
            </>
          ) : null}

          {step === 2 ? (
            <>
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                  <Newspaper size={12} />
                  Выберите источники новостей
                </p>
                <div className="space-y-1.5">
                  {SUGGESTED_FEEDS.map((item) => {
                    const active = selectedFeeds.includes(item.url)
                    return (
                      <button
                        key={item.url}
                        type="button"
                        onClick={() => toggleFeed(item.url)}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[10px] transition ${
                          active
                            ? 'border-cyan-300/30 bg-cyan-300/10 text-cyan-100'
                            : 'border-white/[0.07] bg-white/[0.02] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <span className="truncate">{item.label}</span>
                        <span
                          className={`size-2 shrink-0 rounded-full ${
                            active ? 'bg-cyan-300' : 'bg-white/15'
                          }`}
                        />
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <p className="mb-1 text-[9.5px] text-slate-400">
                  Или введите сайт, @канал или RSS-ссылку:
                </p>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={customFeedUrl}
                    onChange={(event) => setCustomFeedUrl(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        void addCustomFeed()
                      }
                    }}
                    placeholder="habr.com, @channel или RSS URL"
                    className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5 text-[10px] text-slate-200 outline-none placeholder:text-slate-600 focus:border-cyan-300/30"
                  />
                  <button
                    type="button"
                    disabled={discoveringFeed || !customFeedUrl.trim()}
                    onClick={() => void addCustomFeed()}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-2.5 py-1.5 text-[10px] font-medium text-cyan-100 transition hover:bg-cyan-300/20 disabled:opacity-40"
                  >
                    {discoveringFeed ? (
                      <Loader2 size={11} className="animate-spin" />
                    ) : (
                      <Plus size={11} />
                    )}
                    {discoveringFeed ? 'Поиск…' : 'Найти'}
                  </button>
                </div>
                {feedError ? (
                  <p className="mt-1 text-[9px] text-rose-300">{feedError}</p>
                ) : null}
                <p className="mt-1.5 text-[9px] text-slate-500">
                  Выбрано источников: {selectedFeeds.length}
                </p>
              </div>
            </>
          ) : null}

          {error ? (
            <p className="rounded-lg border border-rose-300/20 bg-rose-300/[0.07] px-2.5 py-1.5 text-[9.5px] text-rose-200">
              {error}
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-white/[0.08] bg-black/20 px-4 py-3">
          <button
            type="button"
            onClick={() => void skip()}
            disabled={saving}
            className="text-[10px] text-slate-400 transition hover:text-slate-200 disabled:opacity-40"
          >
            Пропустить
          </button>
          <div className="flex items-center gap-2">
            {step > 0 ? (
              <button
                type="button"
                onClick={() => setStep((prev) => (prev - 1) as 0 | 1 | 2)}
                disabled={saving}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-[10px] text-slate-300 transition hover:bg-white/[0.06]"
              >
                <ArrowLeft size={11} />
                Назад
              </button>
            ) : null}
            {step < 2 ? (
              <button
                type="button"
                onClick={() => setStep((prev) => (prev + 1) as 0 | 1 | 2)}
                className="inline-flex items-center gap-1 rounded-lg border border-cyan-300/25 bg-cyan-300/15 px-3 py-1.5 text-[10px] font-medium text-cyan-100 transition hover:bg-cyan-300/25"
              >
                Далее
                <ArrowRight size={11} />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void finish()}
                disabled={saving}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300/30 bg-emerald-300/15 px-3 py-1.5 text-[10px] font-medium text-emerald-100 transition hover:bg-emerald-300/25 disabled:opacity-50"
              >
                <Check size={11} />
                {saving ? 'Сохраняю…' : 'Готово'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
