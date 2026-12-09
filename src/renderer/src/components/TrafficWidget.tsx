import type { JSX } from 'react'
import { Car, ExternalLink, TrendingDown, TrendingUp, TriangleAlert } from 'lucide-react'
import type { TrafficData, TrafficLocation } from '../../../shared/types'
import { useTraffic } from '../hooks/useTraffic'
import { formatRelative } from '../utils/format'
import { SectionHeader } from './SectionHeader'

interface TrafficWidgetProps {
  location: TrafficLocation
  detached?: boolean
  onDetach?: () => void
  onAttach?: () => void
  onHide?: () => void
}

function pluralBall(level: number): string {
  const mod10 = level % 10
  const mod100 = level % 100
  if (mod10 === 1 && mod100 !== 11) return 'балл'
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'балла'
  return 'баллов'
}

const ICON_STYLES: Record<
  TrafficData['icon'],
  { badge: string; bar: string; text: string }
> = {
  green: {
    badge: 'border-emerald-300/35 bg-emerald-400/15 text-emerald-200',
    bar: 'bg-emerald-400',
    text: 'text-emerald-300'
  },
  yellow: {
    badge: 'border-amber-300/35 bg-amber-400/15 text-amber-200',
    bar: 'bg-amber-400',
    text: 'text-amber-300'
  },
  red: {
    badge: 'border-rose-300/35 bg-rose-400/15 text-rose-200',
    bar: 'bg-rose-400',
    text: 'text-rose-300'
  },
  unknown: {
    badge: 'border-white/15 bg-white/[0.06] text-slate-300',
    bar: 'bg-slate-400',
    text: 'text-slate-300'
  }
}

export function TrafficWidget({
  location,
  detached = false,
  onDetach,
  onAttach,
  onHide
}: TrafficWidgetProps): JSX.Element {
  const { data, loading, refreshing, error, refresh } = useTraffic(location)
  const style = ICON_STYLES[data?.icon ?? 'unknown']

  const openMap = (url: string): void => {
    void window.widgetApi.app.openExternal(url).catch(() => undefined)
  }

  return (
    <section className="glass-card animate-rise-in px-3 pb-2 pt-2.5 [animation-delay:70ms]">
      <SectionHeader
        icon={<Car size={14} />}
        title="Пробки"
        meta={
          <span className="truncate text-[10px] text-slate-400">
            {location.name}
            {loading || refreshing
              ? ' · обновление…'
              : error && data
                ? ' · нет свежих данных'
                : data
                  ? ` · ${formatRelative(data.fetchedAt)}`
                  : ''}
          </span>
        }
        onRefresh={refresh}
        refreshing={loading || refreshing}
        refreshTitle="Обновить пробки"
        detached={detached}
        onDetach={onDetach}
        onAttach={onAttach}
        onHide={detached ? undefined : onHide}
        hideTitle="Скрыть блок «Пробки»"
      />

      {!data && loading ? (
        <div className="mt-2.5 flex animate-pulse items-center gap-3">
          <div className="size-10 rounded-xl bg-white/[0.07]" />
          <div className="flex-1 space-y-2">
            <div className="h-2.5 w-2/3 rounded bg-white/[0.07]" />
            <div className="h-2 w-1/2 rounded bg-white/[0.045]" />
          </div>
        </div>
      ) : !data ? (
        <div className="mt-2 flex items-start gap-2 rounded-xl border border-amber-300/15 bg-amber-300/[0.055] px-2.5 py-2 text-[10px] leading-snug text-amber-100/75">
          <TriangleAlert size={12} className="mt-0.5 shrink-0" />
          <div className="min-w-0">
            <p>{error ?? 'Не удалось загрузить загруженность дорог.'}</p>
            <button
              type="button"
              onClick={refresh}
              className="mt-1 text-[10px] font-medium text-amber-200 underline decoration-amber-200/30 underline-offset-2 hover:decoration-amber-200"
            >
              Попробовать снова
            </button>
          </div>
        </div>
      ) : !data.available || data.level === null ? (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-2.5 py-2">
          <div className="min-w-0">
            <p className="text-[10.5px] font-medium text-slate-200">{location.name}</p>
            <p className="mt-0.5 text-[9.5px] text-slate-400">{data.hint}</p>
          </div>
          <button
            type="button"
            onClick={() => openMap(data.mapUrl)}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-2 py-1 text-[9.5px] font-medium text-cyan-100 transition hover:bg-cyan-300/20"
          >
            <span>Карта</span>
            <ExternalLink size={10} />
          </button>
        </div>
      ) : (
        <div className="mt-2">
          <div className="flex items-center gap-3">
            <div
              className={`flex size-11 shrink-0 flex-col items-center justify-center rounded-xl border ${style.badge}`}
            >
              <span className="text-[20px] font-semibold leading-none tabular-nums">
                {data.level}
              </span>
              <span className="mt-0.5 text-[8px] uppercase tracking-wider opacity-80">
                {pluralBall(data.level)}
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="truncate text-[12px] font-medium text-slate-100">{data.hint}</p>
                {data.trend > 0 ? (
                  <span title="Загруженность растёт" className="text-rose-300">
                    <TrendingUp size={12} />
                  </span>
                ) : data.trend < 0 ? (
                  <span title="Пробки спадают" className="text-emerald-300">
                    <TrendingDown size={12} />
                  </span>
                ) : null}
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 text-[9.5px] text-slate-400">
                <span>{data.time ? `данные на ${data.time}` : 'актуально'}</span>
                <button
                  type="button"
                  onClick={() => openMap(data.mapUrl)}
                  className="inline-flex items-center gap-1 text-cyan-200/80 transition hover:text-cyan-100"
                >
                  <span>На карте</span>
                  <ExternalLink size={9.5} />
                </button>
              </div>
            </div>
          </div>

          <div className="mt-2 grid grid-cols-10 gap-1" aria-hidden="true">
            {Array.from({ length: 10 }, (_, idx) => {
              const filled = idx < (data.level ?? 0)
              return (
                <span
                  key={idx}
                  className={`h-1 rounded-full transition ${
                    filled ? style.bar : 'bg-white/[0.08]'
                  }`}
                />
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}
