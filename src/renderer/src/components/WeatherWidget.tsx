import type { JSX } from 'react'
import {
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Droplets,
  Snowflake,
  Thermometer,
  TriangleAlert,
  Wind
} from 'lucide-react'
import type { WeatherLocation } from '../../../shared/types'
import { useWeather } from '../hooks/useWeather'
import { formatRelative } from '../utils/format'
import {
  extractWeatherAlerts,
  formatTemperature,
  nextPrecipitation,
  weatherLabel
} from '../utils/weather'
import type { WeatherAlertKind } from '../utils/weather'
import { SectionHeader } from './SectionHeader'

interface WeatherWidgetProps {
  location: WeatherLocation
  detached?: boolean
  onDetach?: () => void
  onAttach?: () => void
  onHide?: () => void
}

const ALERT_ICONS: Record<WeatherAlertKind, typeof TriangleAlert> = {
  storm: CloudLightning,
  blizzard: Snowflake,
  snow: Snowflake,
  ice: Snowflake,
  wind: Wind,
  rain: CloudRain,
  fog: CloudFog,
  temp: Thermometer
}

export function WeatherWidget({
  location,
  detached = false,
  onDetach,
  onAttach,
  onHide
}: WeatherWidgetProps): JSX.Element {
  const { data, loading, refreshing, error, refresh } = useWeather(location)
  const precipitation = data ? nextPrecipitation(data.hourly, data.current.time) : ''
  const alerts = data ? extractWeatherAlerts(data) : []
  const today = data?.daily[0]

  return (
    <section className="glass-card animate-rise-in px-3 pb-1.5 pt-2.5 [animation-delay:60ms]">
      <SectionHeader
        icon={<CloudSun size={14} />}
        title="Погода"
        meta={
          <span className="truncate text-[10px] text-slate-400">
            {location.name}
            {loading || refreshing
              ? ' · обновление…'
              : error && data
                ? ' · нет свежих данных'
                : data
                  ? ` · ${formatRelative(data.fetchedAt)}`
                  : ' · Open-Meteo'}
          </span>
        }
        onRefresh={refresh}
        refreshing={loading || refreshing}
        refreshTitle="Обновить погоду"
        detached={detached}
        onDetach={onDetach}
        onAttach={onAttach}
        onHide={detached ? undefined : onHide}
        hideTitle="Скрыть блок «Погода»"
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

          {alerts.length > 0 ? (
            <div className="mt-2 space-y-1">
              {alerts.map((alert) => {
                const Icon = ALERT_ICONS[alert.kind]
                const isDanger = alert.severity === 'danger'
                return (
                  <div
                    key={alert.id}
                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[9.5px] leading-snug ${
                      isDanger
                        ? 'border-rose-300/30 bg-rose-400/12 text-rose-100'
                        : 'border-amber-300/25 bg-amber-400/10 text-amber-100'
                    }`}
                  >
                    <Icon
                      size={11}
                      className={`shrink-0 ${isDanger ? 'text-rose-300' : 'text-amber-300'}`}
                    />
                    <span className="min-w-0 truncate">{alert.label}</span>
                  </div>
                )
              })}
            </div>
          ) : null}
        </div>
      )}
    </section>
  )
}
