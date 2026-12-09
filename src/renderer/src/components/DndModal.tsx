import { useEffect } from 'react'
import type { JSX } from 'react'
import { Gamepad2, Timer } from 'lucide-react'
import type { DndStatus } from '../../../shared/types'

interface DndModalProps {
  dndStatus: DndStatus
  onToggleManual: (enabled: boolean) => void
  onStartTimer: (preset: '1h' | 'morning') => void
  onClearTimer: () => void
  onOpenSettings: () => void
  onClose: () => void
}

function formatUntilTime(iso: string | null): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
}

export function DndModal({
  dndStatus,
  onToggleManual,
  onStartTimer,
  onClearTimer,
  onOpenSettings,
  onClose
}: DndModalProps): JSX.Element {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const untilLabel = formatUntilTime(dndStatus.until)
  const isManual = dndStatus.reasons.includes('manual')
  const isTimer = dndStatus.reasons.includes('timer')
  const isSchedule = dndStatus.reasons.includes('schedule')
  const isFullscreen = dndStatus.reasons.includes('fullscreen')

  return (
    <div
      className="animate-fade-in absolute inset-0 z-[90] flex items-start justify-center bg-[#04070d]/70 p-2.5 pt-14 backdrop-blur-[6px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Режим «Не беспокоить»"
        className="settings-panel animate-rise-in w-60 rounded-2xl border border-white/12 p-2 text-[10.5px] text-slate-100 shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
      >
        <div className="flex items-center justify-between px-2 py-1">
          <span className="font-semibold text-white">Не беспокоить</span>
          {dndStatus.active ? (
            <span className="rounded bg-amber-300/15 px-1.5 py-0.5 text-[9px] font-medium text-amber-200">
              вкл
            </span>
          ) : (
            <span className="text-[9px] text-slate-500">выкл</span>
          )}
        </div>

        {isSchedule || isFullscreen || untilLabel ? (
          <div className="mx-1 mb-1.5 space-y-0.5 rounded-lg border border-white/[0.06] bg-black/25 px-2 py-1.5 text-[9px] text-slate-400">
            {untilLabel ? (
              <div className="flex items-center gap-1 text-amber-200/90">
                <Timer size={10} />
                <span>Таймер до {untilLabel}</span>
              </div>
            ) : null}
            {isSchedule ? <div>Активно по расписанию</div> : null}
            {isFullscreen ? (
              <div className="flex items-center gap-1 text-cyan-200/90">
                <Gamepad2 size={10} />
                <span>Полноэкранное приложение / игра</span>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => {
              onToggleManual(!isManual)
              onClose()
            }}
            className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-slate-200 transition hover:bg-white/[0.07] hover:text-white"
          >
            <span>{isManual ? 'Выключить вручную' : 'Включить сейчас'}</span>
            <span className={`size-2 rounded-full ${isManual ? 'bg-amber-300' : 'bg-white/15'}`} />
          </button>

          <button
            type="button"
            onClick={() => {
              onStartTimer('1h')
              onClose()
            }}
            className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-slate-200 transition hover:bg-white/[0.07] hover:text-white"
          >
            <span>На 1 час</span>
            <span className="text-[9px] text-slate-500">+60 мин</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onStartTimer('morning')
              onClose()
            }}
            className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-slate-200 transition hover:bg-white/[0.07] hover:text-white"
          >
            <span>До утра</span>
            <span className="text-[9px] text-slate-500">08:00</span>
          </button>

          {isTimer ? (
            <button
              type="button"
              onClick={() => {
                onClearTimer()
                onClose()
              }}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-rose-200/90 transition hover:bg-rose-400/15"
            >
              <span>Отменить таймер</span>
            </button>
          ) : null}
        </div>

        <div className="my-1.5 border-t border-white/[0.08]" />
        <button
          type="button"
          onClick={() => {
            onClose()
            onOpenSettings()
          }}
          className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[9.5px] text-slate-400 transition hover:bg-white/[0.07] hover:text-slate-100"
        >
          <span>Расписание и авторежим…</span>
        </button>
      </div>
    </div>
  )
}
