import { useEffect, useState } from 'react'
import type { JSX } from 'react'
import { ExternalLink, RefreshCw, X } from 'lucide-react'
import type { HoroscopeResult, ZodiacSign } from '../../../shared/types'
import { ZODIAC_SIGNS } from '../../../shared/types'
import { ZODIAC_META } from '../../../shared/defaults'
import { formatDateKey } from '../utils/format'
import { horoscopeSource } from '../utils/horoscopeSource'

interface HoroscopeModalProps {
  sign: ZodiacSign
  data: HoroscopeResult | null
  loading: boolean
  fromCache: boolean
  warning: string | null
  onClose: () => void
  onRefresh: () => void
  onSelectSign: (sign: ZodiacSign) => Promise<void>
}

export function HoroscopeModal({
  sign,
  data,
  loading,
  fromCache,
  warning,
  onClose,
  onRefresh,
  onSelectSign
}: HoroscopeModalProps): JSX.Element {
  const [pendingSign, setPendingSign] = useState<ZodiacSign | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const meta = ZODIAC_META[sign]
  const current = data?.sign === sign ? data : null
  const source = current
    ? horoscopeSource(current.provider)
    : { label: 'Европа Плюс', url: 'https://europaplus.ru/horoscope' }
  const period = current ? formatDateKey(current.date) : meta.dates

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const selectSign = async (next: ZodiacSign): Promise<void> => {
    if (next === sign || pendingSign) return
    setPendingSign(next)
    setSaveError(null)
    try {
      await onSelectSign(next)
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Не удалось сохранить знак зодиака')
    } finally {
      setPendingSign(null)
    }
  }

  return (
    <div
      className="animate-fade-in fixed inset-0 z-[80] flex items-center justify-center bg-[#04070d]/70 p-2.5 backdrop-blur-[6px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="horoscope-title"
        className="settings-panel animate-rise-in flex max-h-full w-full flex-col overflow-hidden rounded-2xl border border-white/12 text-slate-100 shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
      >
        <div className="flex shrink-0 items-start justify-between border-b border-white/[0.08] px-4 pb-3 pt-4">
          <div>
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-violet-300/75">
              Ежедневный прогноз
            </p>
            <h2 id="horoscope-title" className="mt-0.5 text-[18px] font-bold tracking-[-0.02em] text-white">
              Гороскоп
            </h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onRefresh}
              className="flex size-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/[0.07] hover:text-slate-100"
              title="Обновить гороскоп"
              aria-label="Обновить гороскоп"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex size-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/[0.07] hover:text-white"
              title="Закрыть"
              aria-label="Закрыть гороскоп"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="widget-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-3.5">
          <div className="glass-card p-3.5">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-[16px] font-semibold tracking-[-0.01em] text-white">
                {meta.label}
              </h3>
              <span className="shrink-0 text-[10px] text-slate-400">{meta.dates}</span>
            </div>
            {!current && loading ? (
              <div className="mt-3 animate-pulse space-y-2">
                <div className="h-2.5 w-full rounded bg-white/[0.08]" />
                <div className="h-2.5 w-11/12 rounded bg-white/[0.06]" />
                <div className="h-2.5 w-8/12 rounded bg-white/[0.05]" />
              </div>
            ) : current ? (
              <p className="select-text mt-2.5 text-[11.5px] leading-[1.6] text-slate-200">
                {current.text}
              </p>
            ) : (
              <p className="mt-2.5 text-[11px] leading-relaxed text-slate-400">
                Не удалось загрузить прогноз. Попробуйте обновить.
              </p>
            )}
            <div className="mt-3 flex items-center gap-2 border-t border-white/[0.06] pt-2.5 text-[9.5px] text-slate-400">
              <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-slate-300">
                {period}
              </span>
              {fromCache ? <span>из кэша 24 ч</span> : <span>актуально на сегодня</span>}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between">
            <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              Выберите знак
            </p>
            <span className="text-[9.5px] text-slate-500">ежедневное обновление</span>
          </div>

          <div className="mt-2.5 grid grid-cols-4 gap-x-2 gap-y-2.5">
            {ZODIAC_SIGNS.map((zodiac) => {
              const item = ZODIAC_META[zodiac]
              const selected = zodiac === sign
              const pending = pendingSign === zodiac
              return (
                <button
                  key={zodiac}
                  type="button"
                  onClick={() => void selectSign(zodiac)}
                  disabled={pendingSign !== null}
                  aria-label={item.label}
                  aria-pressed={selected}
                  title={`${item.label} · ${item.dates}`}
                  className="group flex flex-col items-center gap-1 outline-none disabled:opacity-60"
                >
                  <span
                    className={`zodiac-glyph flex size-10 items-center justify-center rounded-full border text-[20px] transition ${
                      selected
                        ? 'border-violet-300/40 bg-violet-400/25 text-violet-100 shadow-[0_0_18px_rgba(167,139,250,0.28)]'
                        : 'border-white/[0.08] bg-white/[0.04] text-slate-300 group-hover:border-white/20 group-hover:bg-white/[0.08]'
                    } ${pending ? 'animate-pulse' : ''}`}
                  >
                    {item.glyph}
                  </span>
                  <span
                    className={`text-[9.5px] ${
                      selected ? 'font-semibold text-violet-200' : 'text-slate-400'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              )
            })}
          </div>

          {warning ? (
            <p className="mt-3 rounded-lg border border-amber-300/20 bg-amber-300/[0.08] px-2.5 py-2 text-[9.5px] leading-snug text-amber-200/85">
              {warning}
            </p>
          ) : null}
          {saveError ? (
            <p className="mt-3 rounded-lg border border-rose-300/20 bg-rose-300/[0.08] px-2.5 py-2 text-[9.5px] leading-snug text-rose-200">
              {saveError}
            </p>
          ) : null}

          <div className="mt-4 flex items-center justify-between border-t border-white/[0.07] pt-3 text-[9.5px] text-slate-400">
            <span>Источник</span>
            {source.url ? (
              <button
                type="button"
                onClick={() => {
                  void window.widgetApi.app.openExternal(source.url!)
                }}
                className="inline-flex items-center gap-1 font-medium text-slate-300 underline decoration-slate-500/60 underline-offset-2 transition hover:text-violet-300"
              >
                {source.label}
                <ExternalLink size={10} />
              </button>
            ) : (
              <span>{source.label}</span>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
