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
      className="animate-fade-in fixed inset-0 z-[80] flex items-center justify-center bg-[#04070d]/60 p-2.5 backdrop-blur-[3px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="horoscope-title"
        className="animate-rise-in flex max-h-full w-full flex-col overflow-hidden rounded-[26px] border border-white/50 bg-[#f5f6fa] text-slate-900 shadow-[0_28px_90px_rgba(0,0,0,0.6)]"
      >
        <div className="flex shrink-0 items-start justify-between px-5 pb-3 pt-5">
          <div>
            <p className="text-[8px] font-semibold uppercase tracking-[0.16em] text-slate-400">
              Ежедневный прогноз
            </p>
            <h2 id="horoscope-title" className="mt-1 text-[21px] font-bold tracking-[-0.03em] text-[#111827]">
              Гороскоп
            </h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onRefresh}
              className="flex size-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
              title="Обновить гороскоп"
              aria-label="Обновить гороскоп"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex size-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-800"
              title="Закрыть"
              aria-label="Закрыть гороскоп"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        <div className="light-scroll min-h-0 flex-1 overflow-y-auto px-5 pb-5">
          <div className="rounded-[18px] border border-slate-200/80 bg-white p-4 shadow-[0_6px_20px_rgba(15,23,42,0.045)]">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-[18px] font-bold tracking-[-0.02em] text-[#111827]">
                {meta.label}
              </h3>
              <span className="shrink-0 text-[9.5px] text-slate-400">{meta.dates}</span>
            </div>
            {!current && loading ? (
              <div className="mt-3 animate-pulse space-y-2">
                <div className="h-2.5 w-full rounded bg-slate-100" />
                <div className="h-2.5 w-11/12 rounded bg-slate-100" />
                <div className="h-2.5 w-8/12 rounded bg-slate-100" />
              </div>
            ) : current ? (
              <p className="mt-2.5 text-[12px] leading-[1.65] text-slate-600">{current.text}</p>
            ) : (
              <p className="mt-2.5 text-[11px] leading-relaxed text-slate-400">
                Не удалось загрузить прогноз. Попробуйте обновить.
              </p>
            )}
            <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-2.5 text-[9px] text-slate-400">
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-500">
                {period}
              </span>
              {fromCache ? <span>из кэша 24 ч</span> : <span>актуально на сегодня</span>}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between">
            <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              Выберите знак
            </p>
            <span className="text-[9px] text-slate-400">ежедневное обновление</span>
          </div>

          <div className="mt-2 grid grid-cols-4 gap-x-2 gap-y-3">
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
                    className={`zodiac-glyph flex size-10 items-center justify-center rounded-full text-[21px] transition ${
                      selected
                        ? 'bg-[#3557e8] text-white shadow-[0_6px_16px_rgba(53,87,232,0.28)]'
                        : 'bg-[#e8ebf2] text-[#485064] group-hover:bg-[#dde2ec]'
                    } ${pending ? 'animate-pulse' : ''}`}
                  >
                    {item.glyph}
                  </span>
                  <span
                    className={`text-[8px] ${
                      selected ? 'font-semibold text-[#3557e8]' : 'text-slate-400'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              )
            })}
          </div>

          {warning ? (
            <p className="mt-3 rounded-lg bg-amber-50 px-2.5 py-2 text-[8.5px] leading-snug text-amber-700/80">
              {warning}
            </p>
          ) : null}
          {saveError ? (
            <p className="mt-3 rounded-lg bg-rose-50 px-2.5 py-2 text-[8.5px] leading-snug text-rose-600">
              {saveError}
            </p>
          ) : null}

          <div className="mt-4 flex items-center justify-between border-t border-slate-200/70 pt-3 text-[8.5px] text-slate-400">
            <span>Источник</span>
            {source.url ? (
              <button
                type="button"
                onClick={() => {
                  void window.widgetApi.app.openExternal(source.url!)
                }}
                className="inline-flex items-center gap-1 font-medium text-slate-500 underline decoration-slate-300 underline-offset-2 transition hover:text-[#3557e8]"
              >
                {source.label}
                <ExternalLink size={9} />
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
