import { useEffect, useState } from 'react'
import type { JSX } from 'react'
import { Pause, Play, RotateCcw, SkipForward, Volume2, VolumeX } from 'lucide-react'
import {
  formatCountdown,
  POMODORO_PRESETS,
  SIMPLE_TIMER_PRESETS,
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
  break: 'Пауза',
  longBreak: 'Длин.'
}

export function PomodoroModal({ pomodoro: controller, onClose }: PomodoroModalProps): JSX.Element {
  const { pomodoro, timer } = controller
  const [focusInput, setFocusInput] = useState(String(pomodoro.customFocusMin))
  const [breakInput, setBreakInput] = useState(String(pomodoro.customBreakMin))
  const [timerInput, setTimerInput] = useState(String(timer.minutes))

  useEffect(() => {
    setFocusInput(String(pomodoro.customFocusMin))
    setBreakInput(String(pomodoro.customBreakMin))
  }, [pomodoro.customBreakMin, pomodoro.customFocusMin])

  useEffect(() => {
    setTimerInput(String(timer.minutes))
  }, [timer.minutes])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const pomodoroProgress =
    pomodoro.totalMs > 0
      ? Math.min(
          100,
          Math.max(0, ((pomodoro.totalMs - pomodoro.remainingMs) / pomodoro.totalMs) * 100)
        )
      : 0

  const timerProgress =
    timer.totalMs > 0
      ? Math.min(100, Math.max(0, ((timer.totalMs - timer.remainingMs) / timer.totalMs) * 100))
      : 0

  const isFocus = pomodoro.phase === 'focus'
  const pomoAccentText = isFocus ? 'text-cyan-200' : 'text-emerald-200'
  const pomoProgressBg = isFocus ? 'bg-cyan-300' : 'bg-emerald-300'

  const commitCustomIntervals = (rawFocus: string, rawBreak: string): void => {
    const f = Number.parseInt(rawFocus, 10)
    const b = Number.parseInt(rawBreak, 10)
    controller.setCustomIntervals(
      Number.isFinite(f) ? f : pomodoro.customFocusMin,
      Number.isFinite(b) ? b : pomodoro.customBreakMin
    )
  }

  const commitSimpleTimer = (rawMinutes: string): void => {
    const m = Number.parseInt(rawMinutes, 10)
    if (Number.isFinite(m) && m >= 1) {
      controller.setSimpleTimerMinutes(m)
    }
  }

  return (
    <div
      className="animate-fade-in absolute inset-0 z-[90] flex items-start justify-center bg-[#04070d]/70 p-2 pt-14 backdrop-blur-[6px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Помодоро и таймер"
        className="settings-panel widget-scroll animate-rise-in max-h-[calc(100%-3.5rem)] w-72 overflow-y-auto rounded-2xl border border-white/12 p-2.5 text-[10.5px] text-slate-100 shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
      >
        <div className="flex items-center justify-between gap-2 px-0.5 pb-1.5">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-100">Помодоро и таймер</span>
            {pomodoro.completedSessions > 0 ? (
              <span
                className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[9px] tabular-nums text-slate-300"
                title="Завершённые сессии фокуса"
              >
                {pomodoro.completedSessions}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            onClick={controller.toggleSound}
            className="flex size-6 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-white/[0.07] hover:text-slate-100"
            title={controller.soundEnabled ? 'Звук завершения вкл' : 'Звук завершения выкл'}
            aria-label={controller.soundEnabled ? 'Выключить звук' : 'Включить звук'}
          >
            {controller.soundEnabled ? <Volume2 size={12} /> : <VolumeX size={12} />}
          </button>
        </div>

        {/* Блок 1: Помодоро */}
        <div className="rounded-xl border border-white/[0.07] bg-black/25 p-2">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[9.5px] font-medium text-slate-300">Помодоро</span>
            <div className="grid grid-cols-3 gap-0.5 rounded-md border border-white/[0.06] bg-black/25 p-0.5">
              {(['focus', 'break', 'longBreak'] as PomodoroPhase[]).map((phase) => {
                const active = pomodoro.phase === phase
                return (
                  <button
                    key={phase}
                    type="button"
                    onClick={() => controller.selectPomodoroPhase(phase)}
                    className={`rounded px-1.5 py-0.5 text-[8.5px] font-medium transition ${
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
          </div>

          <div className="mt-2 flex items-center justify-between gap-2">
            <div className={`font-mono text-[22px] font-semibold leading-none tabular-nums ${pomoAccentText}`}>
              {formatCountdown(pomodoro.remainingMs)}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={controller.startOrPausePomodoro}
                className={`inline-flex h-6 items-center gap-1 rounded-md border px-2 text-[9.5px] font-medium transition ${
                  pomodoro.running
                    ? 'border-amber-300/30 bg-amber-300/15 text-amber-100 hover:bg-amber-300/25'
                    : isFocus
                      ? 'border-cyan-300/30 bg-cyan-300/15 text-cyan-100 hover:bg-cyan-300/25'
                      : 'border-emerald-300/30 bg-emerald-300/15 text-emerald-100 hover:bg-emerald-300/25'
                }`}
              >
                {pomodoro.running ? <Pause size={10} /> : <Play size={10} />}
                {pomodoro.running ? 'Пауза' : pomodoro.isPaused ? 'Дальше' : 'Старт'}
              </button>
              <button
                type="button"
                onClick={controller.resetPomodoro}
                className="flex size-6 items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-slate-300 transition hover:bg-white/[0.08] hover:text-white"
                title="Сбросить Помодоро"
                aria-label="Сбросить Помодоро"
              >
                <RotateCcw size={10} />
              </button>
              <button
                type="button"
                onClick={controller.skipPomodoroPhase}
                className="flex size-6 items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-slate-300 transition hover:bg-white/[0.08] hover:text-white"
                title="Следующая фаза"
                aria-label="Следующая фаза"
              >
                <SkipForward size={10} />
              </button>
            </div>
          </div>

          <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full rounded-full transition-[width] duration-200 ${pomoProgressBg}`}
              style={{ width: `${pomodoroProgress}%` }}
            />
          </div>

          <div className="mt-2 flex items-center justify-between gap-1">
            <span className="text-[8.5px] text-slate-500">Интервал</span>
            <div className="flex items-center gap-1">
              {(['25-5', '50-10', '15-3', 'custom'] as PomodoroPresetId[]).map((id) => {
                const selected = pomodoro.presetId === id
                const label = id === 'custom' ? 'Свой' : POMODORO_PRESETS[id].label
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => controller.selectPomodoroPreset(id)}
                    className={`rounded border px-1.5 py-0.5 text-[8.5px] transition ${
                      id === 'custom' ? '' : 'font-mono'
                    } ${
                      selected
                        ? 'border-cyan-300/30 bg-cyan-300/15 text-cyan-100'
                        : 'border-white/[0.07] bg-white/[0.02] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
          </div>

          {pomodoro.presetId === 'custom' ? (
            <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-black/20 px-2 py-1 text-[9px] text-slate-300">
              <label className="flex items-center gap-1">
                <span className="text-slate-400">Фокус</span>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={focusInput}
                  onChange={(event) => {
                    setFocusInput(event.target.value)
                    commitCustomIntervals(event.target.value, breakInput)
                  }}
                  className="w-10 rounded border border-white/10 bg-black/30 px-1 py-0.5 text-center font-mono text-[9px] text-slate-100 outline-none focus:border-cyan-300/40"
                />
                <span className="text-slate-500">м</span>
              </label>
              <label className="flex items-center gap-1">
                <span className="text-slate-400">Пауза</span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={breakInput}
                  onChange={(event) => {
                    setBreakInput(event.target.value)
                    commitCustomIntervals(focusInput, event.target.value)
                  }}
                  className="w-10 rounded border border-white/10 bg-black/30 px-1 py-0.5 text-center font-mono text-[9px] text-slate-100 outline-none focus:border-cyan-300/40"
                />
                <span className="text-slate-500">м</span>
              </label>
            </div>
          ) : null}
        </div>

        {/* Блок 2: Независимый таймер */}
        <div className="mt-2 rounded-xl border border-white/[0.07] bg-black/25 p-2">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[9.5px] font-medium text-slate-300">Таймер</span>
            <div className="flex items-center gap-0.5">
              {SIMPLE_TIMER_PRESETS.map((minutes) => {
                const selected = timer.minutes === minutes
                return (
                  <button
                    key={minutes}
                    type="button"
                    onClick={() => controller.setSimpleTimerMinutes(minutes)}
                    className={`rounded border px-1.5 py-0.5 font-mono text-[8.5px] transition ${
                      selected
                        ? 'border-cyan-300/30 bg-cyan-300/15 text-cyan-100'
                        : 'border-white/[0.07] bg-white/[0.02] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {minutes}м
                  </button>
                )
              })}
            </div>
          </div>

          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="font-mono text-[22px] font-semibold leading-none tabular-nums text-cyan-200">
              {formatCountdown(timer.remainingMs)}
            </div>
            <div className="flex items-center gap-1">
              <label className="mr-0.5 flex items-center gap-1">
                <input
                  type="number"
                  min={1}
                  max={300}
                  value={timerInput}
                  onChange={(event) => {
                    setTimerInput(event.target.value)
                    commitSimpleTimer(event.target.value)
                  }}
                  aria-label="Минуты таймера"
                  className="w-11 rounded border border-white/10 bg-black/30 px-1 py-0.5 text-center font-mono text-[9px] text-slate-100 outline-none focus:border-cyan-300/40"
                />
                <span className="text-[8.5px] text-slate-500">м</span>
              </label>
              <button
                type="button"
                onClick={controller.startOrPauseTimer}
                className={`inline-flex h-6 items-center gap-1 rounded-md border px-2 text-[9.5px] font-medium transition ${
                  timer.running
                    ? 'border-amber-300/30 bg-amber-300/15 text-amber-100 hover:bg-amber-300/25'
                    : 'border-cyan-300/30 bg-cyan-300/15 text-cyan-100 hover:bg-cyan-300/25'
                }`}
              >
                {timer.running ? <Pause size={10} /> : <Play size={10} />}
                {timer.running ? 'Пауза' : timer.isPaused ? 'Дальше' : 'Старт'}
              </button>
              <button
                type="button"
                onClick={controller.resetTimer}
                className="flex size-6 items-center justify-center rounded-md border border-white/10 bg-white/[0.04] text-slate-300 transition hover:bg-white/[0.08] hover:text-white"
                title="Сбросить таймер"
                aria-label="Сбросить таймер"
              >
                <RotateCcw size={10} />
              </button>
            </div>
          </div>

          <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-cyan-300 transition-[width] duration-200"
              style={{ width: `${timerProgress}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
