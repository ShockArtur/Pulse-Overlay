import type { JSX } from 'react'
import {
  CloudSun,
  Droplets,
  EyeOff,
  RefreshCw,
  TriangleAlert,
  Wind
} from 'lucide-react'
import type { WeatherLocation } from '../../../shared/types'
import { useWeather } from '../hooks/useWeather'
import { formatRelative } from '../utils/format'
import { formatTemperature, nextPrecipitation, weatherLabel } from '../utils/weather'
import { SectionHeader } from './SectionHeader'

interface WeatherWidgetProps {
  location: WeatherLocation
  onHide: () => void
}

export function WeatherWidget({ location, onHide }: WeatherWidgetProps): JSX.Element {
  const { data, loading, refreshing, error, refresh } = useWeather(location)
  const precipitation = data ? nextPrecipitation(data.hourly, data.current.time) : ''
  const today = data?.daily[0]

  return (
    <section className="glass-card animate-rise-in px-3 pb-1.5 pt-2.5 [animation-delay:60ms]">
      <SectionHeader
        icon={<CloudSun size={14} />}
        title="Погода"
        meta={
          <span className="truncate text-[10px] text-slate-400">
            {location.name}
            {data ? ` · ${formatRelative(data.fetchedAt)}` : ' · Open-Meteo'}
          </span>
        }
        action={
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={refresh}
              className="flex size-6 items-center justify-center rounded-md text-slate-500 transition hover:bg-white/[0.06] hover:text-slate-200"
              title="Обновить погоду"
              aria-label="Обновить погоду"
            >
              <RefreshCw size={12} className={loading || refreshing ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={onHide}
              className="flex size-6 items-center justify-center rounded-md text-slate-500 transition hover:bg-rose-300/10 hover:text-rose-200"
              title="Скрыть блок «Погода»"
              aria-label="Скрыть блок Погода"
            >
              <EyeOff size={12} />
            </button>
          </div>
        }
      />

      {!data && loading ? (
        <div className="mt-3 animate-pulse space-y-2">
          <div className="h-2 w-3/5 rounded bg-white/[0.07]" />
          <div className="flex items-end gap-3">
            <div className="h-10 w-20 rounded bg-white/[0.07]" />
            <div className="mb-1 space-y-2">
              <div className="h-2.5 w-24 rounded bg-white/[0.06]" />
              <div className="h-2 w-32 rounded bg-white/[0.045]" />
            </div>
          </div>
        </div>
      ) : !data ? (
        <div className="mt-2 flex items-start gap-2 rounded-xl border border-amber-300/15 bg-amber-300/[0.055] px-2.5 py-2 text-[10px] leading-snug text-amber-100/75">
          <TriangleAlert size={12} className="mt-0.5 shrink-0" />
          <div className="min-w-0">
            <p>{error ?? 'Не удалось загрузить прогноз погоды.'}</p>
            <button
              type="button"
              onClick={refresh}
              className="mt-1 text-[10px] font-medium text-amber-200 underline decoration-amber-200/30 underline-offset-2 hover:decoration-amber-200"
            >
              Попробовать снова
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-2">
          <p className="text-[10px] text-slate-400">
            Ощущается как {formatTemperature(data.current.apparentTemperature)}
          </p>
          <div className="mt-0.5 flex items-start gap-2.5">
            <span className="shrink-0 text-[46px] font-light leading-[0.95] tracking-[-0.055em] text-white">
              {formatTemperature(data.current.temperature)}
            </span>
            <div className="min-w-0 pt-1">
              <p className="text-[13px] font-medium text-slate-100">
                {weatherLabel(data.current.weatherCode)}
              </p>
              <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-cyan-100/80">
                {precipitation}
              </p>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/[0.055] pt-1.5 text-[9.5px] text-slate-400">
            <span className="flex items-center gap-1">
              <Wind size={10} />
              {Math.round(data.current.windSpeed)} м/с
            </span>
            <span className="flex items-center gap-1">
              <Droplets size={10} />
              {Math.round(data.current.humidity)}%
            </span>
            {today ? (
              <span>
                макс {formatTemperature(today.max)} · мин {formatTemperature(today.min)}
              </span>
            ) : null}
          </div>

          <div className="mt-1 flex items-center justify-between gap-2 text-[9.5px] text-slate-400">
            <button
              type="button"
              onClick={() => {
                void window.widgetApi.app.openExternal('https://open-meteo.com/')
              }}
              className="underline decoration-slate-500/60 underline-offset-2 transition hover:text-cyan-300"
              title="Источник данных: Open-Meteo"
            >
              Open-Meteo
            </button>
            <span className="flex items-center gap-1.5">
              {loading || refreshing ? <span>обновление…</span> : null}
              {error && data ? <span className="text-amber-200/75">нет свежих данных</span> : null}
            </span>
          </div>
        </div>
      )}
    </section>
  )
}
