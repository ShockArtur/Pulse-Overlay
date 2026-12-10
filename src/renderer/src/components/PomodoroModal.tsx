import { useEffect } from 'react'
import type { JSX } from 'react'
import { Pause, Play, RotateCcw, SkipForward, Volume2, VolumeX } from 'lucide-react'
import {
  formatCountdown,
  POMODORO_PRESETS,
  type PomodoroController,
  type PomodoroPhase,
  type PomodoroPresetId
} from '../hooks/usePomodoro'

interface PomodoroModalProps {
  pomodoro: PomodoroController
  onClose: () => void
}

const PHASE_LABELS: Record<PomodoroPhase, string> = {
  focus: 'Фокус',
  break: 'Перерыв',
  longBreak: 'Длинный'
}

export function PomodoroModal({ pomodoro, onClose }: PomodoroModalProps): JSX.Element {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const progress =
    pomodoro.totalMs > 0
      ? Math.min(100, Math.max(0, ((pomodoro.totalMs - pomodoro.remainingMs) / pomodoro.totalMs) * 100))
      : 0

  const isFocus = pomodoro.phase === 'focus'
  const accentText = isFocus ? 'text-cyan-200' : 'text-emerald-200'
  const progressBg = isFocus ? 'bg-cyan-300' : 'bg-emerald-300'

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
        aria-label="Таймер Помодоро"
        className="settings-panel animate-rise-in w-64 rounded-2xl border border-white/12 p-2.5 text-[10.5px] text-slate-100 shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
      >
        <div className="flex items-center justify-between px-1 py-0.5">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-white">Помодоро</span>
            {pomodoro.completedSessions > 0 ? (
              <span className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[9px] tabular-nums text-slate-300">
                {pomodoro.completedSessions}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            onClick={pomodoro.toggleSound}
            className="flex size-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-white/[0.07] hover:text-slate-100"
            title={pomodoro.soundEnabled ? 'Звук завершения вкл' : 'Звук завершения выкл'}
            aria-label={pomodoro.soundEnabled ? 'Выключить звук' : 'Включить звук'}
          >
            {pomodoro.soundEnabled ? <Volume2 size={12} /> : <VolumeX size={12} />}
          </button>
        </div>

        <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg border border-white/[0.06] bg-black/25 p-0.5">
          {(['focus', 'break', 'longBreak'] as PomodoroPhase[]).map((phase) => {
            const active = pomodoro.phase === phase
            return (
              <button
                key={phase}
                type="button"
                onClick={() => pomodoro.selectPhase(phase)}
                className={`rounded-md py-1 text-[9px] font-medium transition ${
                  active
                    ? phase === 'focus'
                      ? 'bg-cyan-300/15 text-cyan-100'
                      : 'bg-emerald-300/15 text-emerald-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {PHASE_LABELS[phase]}
              </button>
            )
          })}
        </div>

        <div className="mt-2.5 rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2.5 text-center">
          <div className={`font-mono text-[26px] font-semibold leading-none tabular-nums ${accentText}`}>
            {formatCountdown(pomodoro.remainingMs)}
          </div>
          <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full rounded-full transition-[width] duration-200 ${progressBg}`}
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="mt-2.5 flex items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={pomodoro.startOrPause}
              className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1 text-[10px] font-medium transition ${
                pomodoro.running
                  ? 'border-amber-300/30 bg-amber-300/15 text-amber-100 hover:bg-amber-300/25'
                  : isFocus
                    ? 'border-cyan-300/30 bg-cyan-300/15 text-cyan-100 hover:bg-cyan-300/25'
                    : 'border-emerald-300/30 bg-emerald-300/15 text-emerald-100 hover:bg-emerald-300/25'
              }`}
            >
              {pomodoro.running ? <Pause size={11} /> : <Play size={11} />}
              {pomodoro.running ? 'Пауза' : pomodoro.isPaused ? 'Продолжить' : 'Старт'}
            </button>
            <button
              type="button"
              onClick={pomodoro.reset}
              className="flex size-7 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-300 transition hover:bg-white/[0.08] hover:text-white"
              title="Сбросить таймер"
              aria-label="Сбросить таймер"
            >
              <RotateCcw size={11} />
            </button>
            <button
              type="button"
              onClick={pomodoro.skipPhase}
              className="flex size-7 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-300 transition hover:bg-white/[0.08] hover:text-white"
              title="Следующая фаза"
              aria-label="Следующая фаза"
            >
              <SkipForward size={11} />
            </button>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between gap-1 px-0.5">
          <span className="text-[9px] text-slate-500">Интервал</span>
          <div className="flex items-center gap-1">
            {(Object.keys(POMODORO_PRESETS) as PomodoroPresetId[]).map((id) => {
              const preset = POMODORO_PRESETS[id]
              const selected = pomodoro.presetId === id
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => pomodoro.selectPreset(id)}
                  className={`rounded-md border px-1.5 py-0.5 font-mono text-[8.5px] transition ${
                    selected
                      ? 'border-cyan-300/30 bg-cyan-300/15 text-cyan-100'
                      : 'border-white/[0.07] bg-white/[0.02] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
