import { useEffect, useState } from 'react'
import type { JSX } from 'react'
import { Pause, Play, RotateCcw, SkipForward, Volume2, VolumeX } from 'lucide-react'
import {
  formatCountdown,
  POMODORO_PRESETS,
  SIMPLE_TIMER_PRESETS,
  type PomodoroController,
  type PomodoroMode,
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
  const [focusInput, setFocusInput] = useState(String(pomodoro.customFocusMin))
  const [breakInput, setBreakInput] = useState(String(pomodoro.customBreakMin))
  const [timerInput, setTimerInput] = useState(String(pomodoro.simpleTimerMin))

  useEffect(() => {
    setFocusInput(String(pomodoro.customFocusMin))
    setBreakInput(String(pomodoro.customBreakMin))
    setTimerInput(String(pomodoro.simpleTimerMin))
  }, [pomodoro.customBreakMin, pomodoro.customFocusMin, pomodoro.simpleTimerMin])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const progress =
    pomodoro.totalMs > 0
      ? Math.min(
          100,
          Math.max(0, ((pomodoro.totalMs - pomodoro.remainingMs) / pomodoro.totalMs) * 100)
        )
      : 0

  const isTimerMode = pomodoro.mode === 'timer'
  const isFocusOrTimer = isTimerMode || pomodoro.phase === 'focus'
  const accentText = isFocusOrTimer ? 'text-cyan-200' : 'text-emerald-200'
  const progressBg = isFocusOrTimer ? 'bg-cyan-300' : 'bg-emerald-300'

  const commitCustomIntervals = (rawFocus: string, rawBreak: string): void => {
    const f = Number.parseInt(rawFocus, 10)
    const b = Number.parseInt(rawBreak, 10)
    pomodoro.setCustomIntervals(
      Number.isFinite(f) ? f : pomodoro.customFocusMin,
      Number.isFinite(b) ? b : pomodoro.customBreakMin
    )
  }

  const commitSimpleTimer = (rawMinutes: string): void => {
    const m = Number.parseInt(rawMinutes, 10)
    if (Number.isFinite(m) && m >= 1) {
      pomodoro.setSimpleTimerMinutes(m)
    }
  }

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
        aria-label="Таймер и Помодоро"
        className="settings-panel animate-rise-in w-64 rounded-2xl border border-white/12 p-2.5 text-[10.5px] text-slate-100 shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
      >
        <div className="flex items-center justify-between gap-2 px-0.5 py-0.5">
          <div className="flex flex-1 gap-1 rounded-lg border border-white/[0.06] bg-black/25 p-0.5">
            {(
              [
                { id: 'pomodoro', label: 'Помодоро' },
                { id: 'timer', label: 'Таймер' }
              ] as Array<{ id: PomodoroMode; label: string }>
            ).map((item) => {
              const active = pomodoro.mode === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => pomodoro.setMode(item.id)}
                  className={`flex-1 rounded-md py-1 text-[9.5px] font-medium transition ${
                    active ? 'bg-cyan-300/15 text-cyan-100' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>
          {!isTimerMode && pomodoro.completedSessions > 0 ? (
            <span
              className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[9px] tabular-nums text-slate-300"
              title="Завершённые сессии фокуса"
            >
              {pomodoro.completedSessions}
            </span>
          ) : null}
          <button
            type="button"
            onClick={pomodoro.toggleSound}
            className="flex size-6 shrink-0 items-center justify-center rounded-md text-slate-400 transition hover:bg-white/[0.07] hover:text-slate-100"
            title={pomodoro.soundEnabled ? 'Звук завершения вкл' : 'Звук завершения выкл'}
            aria-label={pomodoro.soundEnabled ? 'Выключить звук' : 'Включить звук'}
          >
            {pomodoro.soundEnabled ? <Volume2 size={12} /> : <VolumeX size={12} />}
          </button>
        </div>

        {!isTimerMode ? (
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
        ) : null}

        <div className="mt-2.5 rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2.5 text-center">
          <div
            className={`font-mono text-[26px] font-semibold leading-none tabular-nums ${accentText}`}
          >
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
                  : isFocusOrTimer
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
            {!isTimerMode ? (
              <button
                type="button"
                onClick={pomodoro.skipPhase}
                className="flex size-7 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-300 transition hover:bg-white/[0.08] hover:text-white"
                title="Следующая фаза"
                aria-label="Следующая фаза"
              >
                <SkipForward size={11} />
              </button>
            ) : null}
          </div>
        </div>

        {!isTimerMode ? (
          <div className="mt-2 space-y-1.5 px-0.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[9px] text-slate-500">Интервал</span>
              <div className="flex items-center gap-1">
                {(['25-5', '50-10', '15-3', 'custom'] as PomodoroPresetId[]).map((id) => {
                  const selected = pomodoro.presetId === id
                  const label = id === 'custom' ? 'Свой' : POMODORO_PRESETS[id].label
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => pomodoro.selectPreset(id)}
                      className={`rounded-md border px-1.5 py-0.5 text-[8.5px] transition ${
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
              <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-black/20 px-2 py-1.5 text-[9px] text-slate-300">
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
                    className="w-11 rounded border border-white/10 bg-black/30 px-1 py-0.5 text-center font-mono text-[9.5px] text-slate-100 outline-none focus:border-cyan-300/40"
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
                    className="w-11 rounded border border-white/10 bg-black/30 px-1 py-0.5 text-center font-mono text-[9.5px] text-slate-100 outline-none focus:border-cyan-300/40"
                  />
                  <span className="text-slate-500">м</span>
                </label>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="mt-2 space-y-1.5 px-0.5">
            <div className="flex items-center justify-between gap-1">
              {SIMPLE_TIMER_PRESETS.map((minutes) => {
                const selected = pomodoro.simpleTimerMin === minutes
                return (
                  <button
                    key={minutes}
                    type="button"
                    onClick={() => pomodoro.setSimpleTimerMinutes(minutes)}
                    className={`flex-1 rounded-md border py-0.5 font-mono text-[8.5px] transition ${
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
            <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-black/20 px-2 py-1 text-[9px] text-slate-300">
              <span className="text-slate-400">Своё время</span>
              <label className="flex items-center gap-1">
                <input
                  type="number"
                  min={1}
                  max={300}
                  value={timerInput}
                  onChange={(event) => {
                    setTimerInput(event.target.value)
                    commitSimpleTimer(event.target.value)
                  }}
                  className="w-14 rounded border border-white/10 bg-black/30 px-1.5 py-0.5 text-center font-mono text-[9.5px] text-slate-100 outline-none focus:border-cyan-300/40"
                />
                <span className="text-slate-500">мин</span>
              </label>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
