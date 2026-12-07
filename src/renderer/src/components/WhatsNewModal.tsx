import { useEffect } from 'react'
import type { JSX } from 'react'
import { Activity, Check, Sparkles, X } from 'lucide-react'
import { RELEASE_NOTES } from '../../../shared/defaults'

interface WhatsNewModalProps {
  onClose: () => void
}

export function WhatsNewModal({ onClose }: WhatsNewModalProps): JSX.Element {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div
      className="animate-fade-in absolute inset-0 z-[95] flex items-center justify-center bg-[#04070d]/70 p-2.5 backdrop-blur-[6px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="whats-new-title"
        className="settings-panel animate-rise-in flex max-h-full w-full flex-col overflow-hidden rounded-2xl border border-white/12 text-slate-100 shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="relative flex size-8 shrink-0 items-center justify-center rounded-xl border border-cyan-300/25 bg-gradient-to-br from-cyan-400/25 to-violet-500/20">
              <Activity size={16} className="text-cyan-200" strokeWidth={2.2} />
              <span className="absolute -right-0.5 -top-0.5 size-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_rgba(103,232,249,0.9)]" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h2 id="whats-new-title" className="text-[14px] font-semibold text-white">
                  Pulse Overlay
                </h2>
                <span className="rounded-full border border-cyan-300/25 bg-cyan-300/10 px-1.5 py-px font-mono text-[9px] text-cyan-200">
                  v{RELEASE_NOTES.version}
                </span>
              </div>
              <p className="mt-0.5 text-[9.5px] text-slate-400">
                Краткий обзор возможностей и обновлений
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex size-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/[0.07] hover:text-white"
            aria-label="Закрыть обзор"
          >
            <X size={16} />
          </button>
        </div>

        <div className="widget-scroll min-h-0 flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5">
          <section className="glass-card p-3">
            <h3 className="text-[10px] font-semibold uppercase tracking-[0.13em] text-cyan-200/80">
              Основной функционал
            </h3>
            <ul className="mt-2 space-y-1.5">
              {RELEASE_NOTES.features.map((item) => (
                <li key={item} className="flex items-start gap-2 text-[10.5px] leading-snug text-slate-200">
                  <span className="mt-1.5 size-1 shrink-0 rounded-full bg-cyan-300/80" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="glass-card p-3">
            <h3 className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.13em] text-violet-200/85">
              <Sparkles size={11} className="text-violet-300" />
              Что нового
            </h3>
            <ul className="mt-2 space-y-1.5">
              {RELEASE_NOTES.updates.map((item) => (
                <li key={item} className="flex items-start gap-2 text-[10.5px] leading-snug text-slate-300">
                  <span className="mt-1.5 size-1 shrink-0 rounded-full bg-violet-300/80" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-white/[0.08] bg-black/20 px-4 py-3">
          <span className="text-[9.5px] text-slate-400">Показывается один раз после обновления</span>
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 rounded-lg border border-cyan-300/25 bg-cyan-300/15 px-3.5 py-1.5 text-[10.5px] font-medium text-cyan-100 transition hover:bg-cyan-300/20"
          >
            <Check size={12} />
            Понятно
          </button>
        </div>
      </div>
    </div>
  )
}
