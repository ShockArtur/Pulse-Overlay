import { useState } from 'react'
import type { JSX } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, ExternalLink, EyeOff, RefreshCw, Sparkles } from 'lucide-react'
import type { ZodiacSign } from '../../../shared/types'
import { ZODIAC_META } from '../../../shared/defaults'
import { useHoroscope } from '../hooks/useHoroscope'
import { formatDateKey } from '../utils/format'
import { horoscopeSource } from '../utils/horoscopeSource'
import { HoroscopeModal } from './HoroscopeModal'
import { SectionHeader } from './SectionHeader'

interface HoroscopeWidgetProps {
  sign: ZodiacSign
  onSelectSign: (sign: ZodiacSign) => Promise<void>
  onModalChange?: (open: boolean) => void
  onHide: () => void
}

export function HoroscopeWidget({
  sign,
  onSelectSign,
  onModalChange,
  onHide
}: HoroscopeWidgetProps): JSX.Element {
  const { data, loading, fromCache, warning, refresh } = useHoroscope(sign)
  const [detailOpen, setDetailOpen] = useState(false)

  const setModalOpen = (open: boolean): void => {
    setDetailOpen(open)
    onModalChange?.(open)
  }
  const meta = ZODIAC_META[sign]
  const source = data
    ? horoscopeSource(data.provider)
    : { label: 'Европа Плюс', url: 'https://europaplus.ru/horoscope' }

  return (
    <>
    <section className="glass-card animate-rise-in relative overflow-hidden px-3 pb-1.5 pt-2.5 [animation-delay:80ms]">
      <div className="pointer-events-none absolute -right-8 -top-10 size-32 rounded-full bg-violet-400/10 blur-3xl" />
      <SectionHeader
        icon={<Sparkles size={14} />}
        title="Гороскоп"
        meta={
          <span className="truncate text-[10px] text-slate-400">
            {meta.label} · {data ? formatDateKey(data.date) : meta.dates}
          </span>
        }
        action={
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={refresh}
              className="flex size-6 items-center justify-center rounded-md text-slate-500 transition hover:bg-white/[0.06] hover:text-slate-200"
              title="Обновить гороскоп"
              aria-label="Обновить гороскоп"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={onHide}
              className="flex size-6 items-center justify-center rounded-md text-slate-500 transition hover:bg-rose-300/10 hover:text-rose-200"
              title="Скрыть блок «Гороскоп»"
              aria-label="Скрыть блок Гороскоп"
            >
              <EyeOff size={12} />
            </button>
          </div>
        }
      />

      {!data && loading ? (
        <div className="mt-3 animate-pulse space-y-2">
          <div className="h-2.5 w-full rounded bg-white/[0.07]" />
          <div className="h-2.5 w-10/12 rounded bg-white/[0.06]" />
          <div className="h-2.5 w-7/12 rounded bg-white/[0.045]" />
        </div>
      ) : data ? (
        <div className="relative mt-2 flex gap-2.5">
          <div className="flex size-9 shrink-0 flex-col items-center justify-center rounded-xl border border-violet-300/15 bg-violet-300/[0.07]">
            <span className="zodiac-glyph text-[20px] leading-none text-violet-200">{meta.glyph}</span>
            <span className="mt-0.5 text-[7px] uppercase tracking-[0.12em] text-violet-300/60">
              {sign.slice(0, 3)}
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <p className="select-text line-clamp-3 text-[10.5px] leading-[1.45] text-slate-300">
              {data.text}
            </p>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="mt-1 flex items-center gap-0.5 text-[10px] font-medium text-violet-300/85 transition hover:text-violet-200"
              aria-haspopup="dialog"
            >
              Читать
              <ChevronRight size={10} />
            </button>
          </div>
        </div>
      ) : null}

      <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-white/[0.055] pt-1.5 text-[9.5px] text-slate-400">
        <span className="flex min-w-0 items-center gap-1.5">
          <span
            className={`size-1 rounded-full ${
              data?.source === 'fallback' ? 'bg-amber-300' : 'bg-violet-300'
            }`}
          />
          {data?.source === 'fallback' || !source.url ? (
            <span className="truncate">{source.label}</span>
          ) : (
            <button
              type="button"
              className="inline-flex min-w-0 items-center gap-0.5 truncate underline decoration-slate-600/50 underline-offset-2 transition hover:text-violet-300"
              title={source.label}
              onClick={() => {
                void window.widgetApi.app.openExternal(source.url!)
              }}
            >
              {source.label}
              <ExternalLink size={8} className="shrink-0" />
            </button>
          )}
          {fromCache ? <span className="shrink-0">· кэш 24 ч</span> : null}
        </span>
        {loading && data ? <span className="shrink-0">обновление…</span> : null}
      </div>

      {warning ? (
        <p className="mt-1 line-clamp-1 text-[8.5px] leading-snug text-amber-200/55" title={warning}>
          {warning}
        </p>
      ) : null}
    </section>

    {detailOpen
      ? createPortal(
          <HoroscopeModal
            sign={sign}
            data={data}
            loading={loading}
            fromCache={fromCache}
            warning={warning}
            onClose={() => setModalOpen(false)}
            onRefresh={refresh}
            onSelectSign={onSelectSign}
          />,
          document.body
        )
      : null}
    </>
  )
}
