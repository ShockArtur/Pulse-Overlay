import { useEffect, useState } from 'react'
import type { JSX } from 'react'
import { Activity, BellOff, Minus, Moon, Pin, Settings2, Timer, X } from 'lucide-react'
import type { DndStatus } from '../../../shared/types'
import { formatCountdown, type PomodoroController } from '../hooks/usePomodoro'
import { formatClock } from '../utils/format'

interface HeaderProps {
  alwaysOnTop: boolean
  onToggleAlwaysOnTop: () => void
  onOpenSettings: () => void
  dndStatus: DndStatus
  dndMenuOpen: boolean
  onToggleDndMenu: () => void
  pomodoro: PomodoroController
  timerVisible: boolean
  onToggleTimerSection: () => void
}

export function Header({
  alwaysOnTop,
  onToggleAlwaysOnTop,
  onOpenSettings,
  dndStatus,
  dndMenuOpen,
  onToggleDndMenu,
  pomodoro,
  timerVisible,
  onToggleTimerSection
}: HeaderProps): JSX.Element {
  const [clock, setClock] = useState(() => formatClock())
  const [confirmQuit, setConfirmQuit] = useState(false)

  useEffect(() => {
    const timer = window.setInterval(() => setClock(formatClock()), 15_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!confirmQuit) return
    const timer = window.setTimeout(() => setConfirmQuit(false), 3000)
    return () => window.clearTimeout(timer)
  }, [confirmQuit])

  const formatUntilTime = (iso: string | null): string | null => {
    if (!iso) return null
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return null
    return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
  }

  const untilLabel = formatUntilTime(dndStatus.until)

  const pomoActive = pomodoro.pomodoro.running || pomodoro.pomodoro.isPaused
  const timerActive = pomodoro.timer.running || pomodoro.timer.isPaused
  const showTimerChip = pomoActive || timerActive

  const headerTimerText =
    pomoActive && timerActive
      ? `${formatCountdown(pomodoro.pomodoro.remainingMs)} · ${formatCountdown(pomodoro.timer.remainingMs)}`
      : pomoActive
        ? formatCountdown(pomodoro.pomodoro.remainingMs)
        : formatCountdown(pomodoro.timer.remainingMs)

  const timerTooltipParts: string[] = []
  if (pomoActive) {
    timerTooltipParts.push(
      `Помодоро (${pomodoro.pomodoro.phase === 'focus' ? 'Фокус' : 'Перерыв'}): ${formatCountdown(pomodoro.pomodoro.remainingMs)}`
    )
  }
  if (timerActive) {
    timerTooltipParts.push(`Таймер: ${formatCountdown(pomodoro.timer.remainingMs)}`)
  }
  const timerTooltip =
    timerTooltipParts.length > 0 ? timerTooltipParts.join(' · ') : 'Помодоро и таймер'

  const hideWindow = (): void => {
    void window.widgetApi.window.hide()
  }
  const quitApplication = (): void => {
    if (!confirmQuit) {
      setConfirmQuit(true)
      return
    }
    void window.widgetApi.app.quit()
  }

  return (
    <header
      data-tauri-drag-region
      className="drag-region relative z-20 flex h-14 shrink-0 items-center justify-between border-b border-white/[0.075] px-4"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="relative flex size-9 shrink-0 items-center justify-center rounded-xl border border-cyan-300/25 bg-gradient-to-br from-cyan-400/25 to-violet-500/20 shadow-[0_0_24px_rgba(34,211,238,0.12)]">
          <Activity size={17} className="text-cyan-200" strokeWidth={2.2} />
          <span className="absolute -right-0.5 -top-0.5 size-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_rgba(103,232,249,0.9)]" />
        </div>
      </div>

      <div className="no-drag flex items-center gap-1">
        <span className="mr-1 font-mono text-[11px] tabular-nums text-slate-300">{clock}</span>
        <button
          type="button"
          onClick={onToggleTimerSection}
          aria-pressed={timerVisible}
          className={`relative flex h-7 items-center justify-center gap-1 rounded-lg transition hover:bg-white/[0.07] active:scale-95 ${
            showTimerChip ? 'px-1.5' : 'w-7'
          } ${
            pomodoro.justFinished
              ? 'animate-alert-blink border border-rose-300/45 bg-rose-400/20 text-rose-100'
              : pomodoro.anyRunning
                ? pomoActive && !pomodoro.timer.running && pomodoro.pomodoro.phase !== 'focus'
                  ? 'bg-emerald-300/10 text-emerald-200'
                  : 'bg-cyan-300/10 text-cyan-200'
                : pomodoro.anyPaused
                  ? 'bg-amber-300/10 text-amber-200'
                  : timerVisible
                    ? 'bg-white/[0.06] text-slate-200'
                    : 'text-slate-400 hover:text-slate-200'
          }`}
          title={
            timerTooltipParts.length > 0
              ? `${timerTooltip} (${timerVisible ? 'скрыть блок' : 'показать блок'})`
              : timerVisible
                ? 'Скрыть блок «Помодоро и таймер»'
                : 'Показать блок «Помодоро и таймер»'
          }
          aria-label="Помодоро и таймер"
        >
          <Timer size={13} className={showTimerChip ? '' : 'opacity-70'} />
          {showTimerChip ? (
            <span className="font-mono text-[10px] font-medium tabular-nums">
              {headerTimerText}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          onClick={onToggleDndMenu}
          aria-pressed={dndStatus.active}
          aria-expanded={dndMenuOpen}
          className={`relative flex size-7 items-center justify-center rounded-lg transition hover:bg-white/[0.07] active:scale-95 ${
            dndStatus.active ? 'text-amber-300' : 'text-slate-400 hover:text-slate-200'
          }`}
          title={
            dndStatus.active
              ? `Не беспокоить (вкл${untilLabel ? ` до ${untilLabel}` : ''})`
              : 'Режим «Не беспокоить»'
          }
          aria-label="Режим «Не беспокоить»"
        >
          {dndStatus.active ? <BellOff size={13} /> : <Moon size={13} className="opacity-70" />}
          {dndStatus.active ? (
            <span className="absolute right-1 top-1 size-1.5 rounded-full bg-amber-300 shadow-[0_0_6px_rgba(252,211,77,0.9)]" />
          ) : null}
        </button>
        <button
          type="button"
          onClick={onToggleAlwaysOnTop}
          aria-pressed={alwaysOnTop}
          className={`flex size-7 items-center justify-center rounded-lg transition hover:bg-white/[0.07] active:scale-95 ${
            alwaysOnTop ? 'text-cyan-300' : 'text-slate-400 hover:text-slate-200'
          }`}
          title={alwaysOnTop ? 'Поверх всех окон (вкл)' : 'Поверх всех окон (выкл)'}
          aria-label="Переключить режим поверх всех окон"
        >
          <Pin size={13} className={alwaysOnTop ? 'fill-cyan-300/20' : 'opacity-60'} />
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex size-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/[0.07] hover:text-slate-100 active:scale-95"
          title="Настройки"
          aria-label="Открыть настройки"
        >
          <Settings2 size={15} />
        </button>
        <button
          type="button"
          onClick={hideWindow}
          className="flex size-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/[0.07] hover:text-slate-100 active:scale-95"
          title="Скрыть виджет"
          aria-label="Скрыть виджет"
        >
          <Minus size={16} />
        </button>
        <button
          type="button"
          onClick={quitApplication}
          className={`flex size-7 items-center justify-center rounded-lg transition active:scale-95 ${
            confirmQuit
              ? 'border border-rose-300/40 bg-rose-400/20 text-rose-100'
              : 'text-slate-400 hover:bg-rose-400/10 hover:text-rose-200'
          }`}
          title={confirmQuit ? 'Нажмите ещё раз для полного выхода' : 'Выйти полностью'}
          aria-label={confirmQuit ? 'Подтвердить выход из приложения' : 'Выйти из приложения'}
        >
          <X size={15} />
        </button>
      </div>
    </header>
  )
}
