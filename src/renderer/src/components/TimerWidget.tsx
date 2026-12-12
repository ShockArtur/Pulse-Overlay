import { useEffect, useState } from 'react'
import type { JSX } from 'react'
import { Pause, Play, RotateCcw, SkipForward, Timer, Volume2, VolumeX } from 'lucide-react'
import {
  formatCountdown,
  POMODORO_PRESETS,
  SIMPLE_TIMER_PRESETS,
  type PomodoroController,
  type PomodoroPhase,
  type PomodoroPresetId
} from '../hooks/usePomodoro'
import { SectionHeader } from './SectionHeader'

interface TimerWidgetProps {
  controller: PomodoroController
  detached?: boolean
  onDetach?: () => void
  onAttach?: () => void
  onHide?: () => void
}

type TimerViewTab = 'pomodoro' | 'timer'

const VIEW_STORAGE_KEY = 'pulse:timer-active-view'

const PHASE_LABELS: Record<PomodoroPhase, string> = {
  focus: 'Фокус',
  break: 'Пауза',
  longBreak: 'Длин.'
}

function loadInitialView(): TimerViewTab {
  try {
    return localStorage.getItem(VIEW_STORAGE_KEY) === 'timer' ? 'timer' : 'pomodoro'
  } catch {
    return 'pomodoro'
  }
}

export function TimerWidget({
  controller,
  detached = false,
  onDetach,
  onAttach,
  onHide
}: TimerWidgetProps): JSX.Element {
  const { pomodoro, timer } = controller
  const [activeView, setActiveView] = useState<TimerViewTab>(() => loadInitialView())
  const [focusInput, setFocusInput] = useState(String(pomodoro.customFocusMin))
  const [breakInput, setBreakInput] = useState(String(pomodoro.customBreakMin))
  const [timerHourInput, setTimerHourInput] = useState(String(timer.hours))
  const [timerMinInput, setTimerMinInput] = useState(String(timer.minutes))
  const [timerSecInput, setTimerSecInput] = useState(String(timer.seconds))

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, activeView)
    } catch {
      // Ignore storage errors.
    }
  }, [activeView])

  useEffect(() => {
    setFocusInput(String(pomodoro.customFocusMin))
    setBreakInput(String(pomodoro.customBreakMin))
  }, [pomodoro.customBreakMin, pomodoro.customFocusMin])

  useEffect(() => {
    setTimerHourInput(String(timer.hours))
    setTimerMinInput(String(timer.minutes))
    setTimerSecInput(String(timer.seconds))
  }, [timer.hours, timer.minutes, timer.seconds])

  useEffect(() => {
    if (controller.finishSeq > 0 && controller.lastFinishedKind) {
      setActiveView(controller.lastFinishedKind)
    }
  }, [controller.finishSeq, controller.lastFinishedKind])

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

  const commitSimpleTimer = (rawHours: string, rawMinutes: string, rawSeconds: string): void => {
    const h = Number.parseInt(rawHours, 10)
    const m = Number.parseInt(rawMinutes, 10)
    const s = Number.parseInt(rawSeconds, 10)
    controller.setSimpleTimerDuration(
      Number.isFinite(h) ? h : timer.hours,
      Number.isFinite(m) ? m : timer.minutes,
      Number.isFinite(s) ? s : timer.seconds
    )
  }

  const pomoActive = pomodoro.running || pomodoro.isPaused
  const timerActive = timer.running || timer.isPaused

  return (
    <section
      className={`glass-card animate-rise-in px-3 pb-2 pt-2.5 [animation-delay:45ms] ${
        controller.justFinished ? 'animate-alert-blink' : ''
      }`}
    >
      <SectionHeader
        icon={<Timer size={14} />}
        title="Помодоро и таймер"
        extraAction={
          <button
            type="button"
            onClick={controller.toggleSound}
            className="flex size-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-white/[0.06] hover:text-slate-100"
            title={controller.soundEnabled ? 'Звук завершения вкл' : 'Звук завершения выкл'}
            aria-label={controller.soundEnabled ? 'Выключить звук' : 'Включить звук'}
          >
            {controller.soundEnabled ? <Volume2 size={12} /> : <VolumeX size={12} />}
          </button>
        }
        detached={detached}
        onDetach={onDetach}
        onAttach={onAttach}
        onHide={detached ? undefined : onHide}
        hideTitle="Скрыть блок «Таймер»"
      />

      {/* Компактный переключатель формата без сброса активного отсчёта */}
      <div className="mt-2 grid grid-cols-2 gap-1 rounded-lg border border-white/[0.06] bg-black/25 p-0.5">
        <button
          type="button"
          onClick={() => setActiveView('pomodoro')}
          className={`flex items-center justify-center gap-1.5 rounded-md py-1 text-[9.5px] font-medium transition ${
            activeView === 'pomodoro'
              ? 'bg-cyan-300/15 text-cyan-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>Помодоро</span>
          {pomoActive ? (
            <span
              className={`font-mono text-[8.5px] tabular-nums ${
                pomodoro.running
                  ? isFocus
                    ? 'text-cyan-200'
                    : 'text-emerald-200'
                  : 'text-amber-200'
              }`}
            >
              {formatCountdown(pomodoro.remainingMs)}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          onClick={() => setActiveView('timer')}
          className={`flex items-center justify-center gap-1.5 rounded-md py-1 text-[9.5px] font-medium transition ${
            activeView === 'timer'
              ? 'bg-cyan-300/15 text-cyan-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <span>Таймер</span>
          {timerActive ? (
            <span
              className={`font-mono text-[8.5px] tabular-nums ${
                timer.running ? 'text-cyan-200' : 'text-amber-200'
              }`}
            >
              {formatCountdown(timer.remainingMs)}
            </span>
          ) : null}
        </button>
      </div>

      {activeView === 'pomodoro' ? (
        <div className="mt-1.5 rounded-xl border border-white/[0.07] bg-black/20 p-2">
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[9.5px] font-medium text-slate-400"
              title="Количество завершённых сессий фокуса"
            >
              Сессий:{' '}
              <span className="font-mono text-slate-200">{pomodoro.completedSessions}</span>
            </span>
            <div className="flex items-center gap-1.5">
              <span className="text-[9px] text-slate-400">Фаза</span>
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
          </div>

          <div className="mt-1.5 flex items-center justify-between gap-2">
            <div
              className={`font-mono text-[21px] font-semibold leading-none tabular-nums ${pomoAccentText}`}
            >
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

          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full rounded-full transition-[width] duration-200 ${pomoProgressBg}`}
              style={{ width: `${pomodoroProgress}%` }}
            />
          </div>

          <div className="mt-1.5 flex items-center justify-between gap-1">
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
                  inputMode="numeric"
                  min={1}
                  max={180}
                  value={focusInput}
                  onChange={(event) => {
                    setFocusInput(event.target.value)
                    commitCustomIntervals(event.target.value, breakInput)
                  }}
                  className="no-spinner w-9 rounded border border-white/10 bg-black/30 px-1 py-0.5 text-center font-mono text-[9px] text-slate-100 outline-none focus:border-cyan-300/40"
                />
                <span className="text-slate-500">м</span>
              </label>
              <label className="flex items-center gap-1">
                <span className="text-slate-400">Пауза</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={60}
                  value={breakInput}
                  onChange={(event) => {
                    setBreakInput(event.target.value)
                    commitCustomIntervals(focusInput, event.target.value)
                  }}
                  className="no-spinner w-9 rounded border border-white/10 bg-black/30 px-1 py-0.5 text-center font-mono text-[9px] text-slate-100 outline-none focus:border-cyan-300/40"
                />
                <span className="text-slate-500">м</span>
              </label>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="mt-1.5 rounded-xl border border-white/[0.07] bg-black/20 p-2">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[9.5px] font-medium text-slate-300">Время</span>
            <div className="flex items-center gap-0.5">
              {SIMPLE_TIMER_PRESETS.map((minutes) => {
                const selected = timer.hours === 0 && timer.minutes === minutes && timer.seconds === 0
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

          <div className="mt-1.5 flex items-center justify-between gap-1.5">
            <div className="font-mono text-[19px] font-semibold leading-none tabular-nums text-cyan-200">
              {formatCountdown(timer.remainingMs)}
            </div>
            <div className="flex items-center gap-1">
              <label className="flex items-center gap-0.5">
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={48}
                  value={timerHourInput}
                  onChange={(event) => {
                    setTimerHourInput(event.target.value)
                    commitSimpleTimer(event.target.value, timerMinInput, timerSecInput)
                  }}
                  aria-label="Часы таймера"
                  className="no-spinner w-7 rounded border border-white/10 bg-black/30 px-0.5 py-0.5 text-center font-mono text-[9px] text-slate-100 outline-none focus:border-cyan-300/40"
                />
                <span className="text-[8.5px] text-slate-500">ч</span>
              </label>
              <label className="flex items-center gap-0.5">
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={60}
                  value={timerMinInput}
                  onChange={(event) => {
                    setTimerMinInput(event.target.value)
                    commitSimpleTimer(timerHourInput, event.target.value, timerSecInput)
                  }}
                  aria-label="Минуты таймера"
                  className="no-spinner w-7 rounded border border-white/10 bg-black/30 px-0.5 py-0.5 text-center font-mono text-[9px] text-slate-100 outline-none focus:border-cyan-300/40"
                />
                <span className="text-[8.5px] text-slate-500">м</span>
              </label>
              <label className="mr-0.5 flex items-center gap-0.5">
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={60}
                  value={timerSecInput}
                  onChange={(event) => {
                    setTimerSecInput(event.target.value)
                    commitSimpleTimer(timerHourInput, timerMinInput, event.target.value)
                  }}
                  aria-label="Секунды таймера"
                  className="no-spinner w-7 rounded border border-white/10 bg-black/30 px-0.5 py-0.5 text-center font-mono text-[9px] text-slate-100 outline-none focus:border-cyan-300/40"
                />
                <span className="text-[8.5px] text-slate-500">с</span>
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

          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-cyan-300 transition-[width] duration-200"
              style={{ width: `${timerProgress}%` }}
            />
          </div>
        </div>
      )}
    </section>
  )
}
