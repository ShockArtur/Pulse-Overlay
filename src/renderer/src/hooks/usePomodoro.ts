import { useCallback, useEffect, useState } from 'react'

export type PomodoroPhase = 'focus' | 'break' | 'longBreak'
export type PomodoroPresetId = '25-5' | '50-10' | '15-3' | 'custom'
export type TimerKind = 'pomodoro' | 'timer'

export interface PomodoroPreset {
  id: Exclude<PomodoroPresetId, 'custom'>
  label: string
  focusMin: number
  breakMin: number
  longBreakMin: number
}

export const POMODORO_PRESETS: Record<Exclude<PomodoroPresetId, 'custom'>, PomodoroPreset> = {
  '25-5': { id: '25-5', label: '25 / 5', focusMin: 25, breakMin: 5, longBreakMin: 15 },
  '50-10': { id: '50-10', label: '50 / 10', focusMin: 50, breakMin: 10, longBreakMin: 20 },
  '15-3': { id: '15-3', label: '15 / 3', focusMin: 15, breakMin: 3, longBreakMin: 10 }
}

export const SIMPLE_TIMER_PRESETS = [5, 10, 15, 30, 60] as const

interface StoredPomodoroChannel {
  presetId: PomodoroPresetId
  customFocusMin: number
  customBreakMin: number
  phase: PomodoroPhase
  running: boolean
  endAt: number | null
  remainingMs: number
  completedSessions: number
}

interface StoredTimerChannel {
  hours: number
  minutes: number
  seconds: number
  running: boolean
  endAt: number | null
  remainingMs: number
  runTotalMs?: number | null
}

interface StoredCombinedState {
  pomodoro: StoredPomodoroChannel
  timer: StoredTimerChannel
  soundEnabled: boolean
}

const STORAGE_KEY = 'pulse:pomodoro-v2'
const LEGACY_STORAGE_KEY = 'pulse:pomodoro-v1'

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, Math.round(value)))
}

function getPomodoroDurationMs(
  channel: Pick<StoredPomodoroChannel, 'presetId' | 'customFocusMin' | 'customBreakMin' | 'phase'>
): number {
  if (channel.presetId === 'custom') {
    const focusMin = clampInt(channel.customFocusMin, 1, 180)
    const breakMin = clampInt(channel.customBreakMin, 1, 60)
    if (channel.phase === 'focus') return focusMin * 60_000
    if (channel.phase === 'longBreak') return Math.min(60, breakMin * 3) * 60_000
    return breakMin * 60_000
  }
  const preset = POMODORO_PRESETS[channel.presetId] ?? POMODORO_PRESETS['25-5']
  if (channel.phase === 'focus') return preset.focusMin * 60_000
  if (channel.phase === 'longBreak') return preset.longBreakMin * 60_000
  return preset.breakMin * 60_000
}

function getTimerDurationMs(hours: number, minutes: number, seconds = 0): number {
  const totalSec =
    clampInt(hours, 0, 48) * 3600 + clampInt(minutes, 0, 60) * 60 + clampInt(seconds, 0, 60)
  return Math.max(1, totalSec) * 1000
}

function createDefaultState(): StoredCombinedState {
  return {
    pomodoro: {
      presetId: '25-5',
      customFocusMin: 30,
      customBreakMin: 5,
      phase: 'focus',
      running: false,
      endAt: null,
      remainingMs: 25 * 60_000,
      completedSessions: 0
    },
    timer: {
      hours: 0,
      minutes: 10,
      seconds: 0,
      running: false,
      endAt: null,
      remainingMs: 10 * 60_000,
      runTotalMs: null
    },
    soundEnabled: true
  }
}

function sanitizePomodoroChannel(raw: Partial<StoredPomodoroChannel> | undefined): StoredPomodoroChannel {
  const defaults = createDefaultState().pomodoro
  if (!raw || typeof raw !== 'object') return defaults
  const presetId: PomodoroPresetId =
    raw.presetId === 'custom' || (raw.presetId && raw.presetId in POMODORO_PRESETS)
      ? raw.presetId
      : defaults.presetId
  const phase: PomodoroPhase =
    raw.phase === 'focus' || raw.phase === 'break' || raw.phase === 'longBreak'
      ? raw.phase
      : defaults.phase
  const customFocusMin =
    typeof raw.customFocusMin === 'number' ? clampInt(raw.customFocusMin, 1, 180) : defaults.customFocusMin
  const customBreakMin =
    typeof raw.customBreakMin === 'number' ? clampInt(raw.customBreakMin, 1, 60) : defaults.customBreakMin
  const completedSessions =
    typeof raw.completedSessions === 'number' ? Math.max(0, raw.completedSessions) : 0

  const base: StoredPomodoroChannel = {
    presetId,
    customFocusMin,
    customBreakMin,
    phase,
    running: false,
    endAt: null,
    remainingMs: 0,
    completedSessions
  }
  const fallbackMs = getPomodoroDurationMs(base)
  const remainingMs =
    typeof raw.remainingMs === 'number' && raw.remainingMs > 0 ? raw.remainingMs : fallbackMs
  const running = Boolean(raw.running) && typeof raw.endAt === 'number'
  const endAt = running && typeof raw.endAt === 'number' ? raw.endAt : null
  const liveRemaining = endAt ? Math.max(0, endAt - Date.now()) : remainingMs

  if (running && liveRemaining === 0) {
    return { ...base, running: false, endAt: null, remainingMs: fallbackMs }
  }
  return { ...base, running, endAt, remainingMs: liveRemaining }
}

function sanitizeTimerChannel(raw: Partial<StoredTimerChannel> | undefined): StoredTimerChannel {
  const defaults = createDefaultState().timer
  if (!raw || typeof raw !== 'object') return defaults
  const hours =
    typeof raw.hours === 'number' ? clampInt(raw.hours, 0, 48) : defaults.hours
  const minutes =
    typeof raw.minutes === 'number' ? clampInt(raw.minutes, 0, 60) : defaults.minutes
  const seconds =
    typeof raw.seconds === 'number' ? clampInt(raw.seconds, 0, 60) : defaults.seconds
  const fallbackMs = getTimerDurationMs(hours, minutes, seconds)
  const remainingMs =
    typeof raw.remainingMs === 'number' && raw.remainingMs > 0 ? raw.remainingMs : fallbackMs
  const running = Boolean(raw.running) && typeof raw.endAt === 'number'
  const endAt = running && typeof raw.endAt === 'number' ? raw.endAt : null
  const liveRemaining = endAt ? Math.max(0, endAt - Date.now()) : remainingMs
  const runTotalMs =
    typeof raw.runTotalMs === 'number' && raw.runTotalMs > 0 ? raw.runTotalMs : null

  if (running && liveRemaining === 0) {
    return {
      hours,
      minutes,
      seconds,
      running: false,
      endAt: null,
      remainingMs: fallbackMs,
      runTotalMs: null
    }
  }
  return { hours, minutes, seconds, running, endAt, remainingMs: liveRemaining, runTotalMs }
}

function loadInitialState(): StoredCombinedState {
  const fallback = createDefaultState()
  try {
    const rawV2 = localStorage.getItem(STORAGE_KEY)
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<StoredCombinedState>
      return {
        pomodoro: sanitizePomodoroChannel(parsed.pomodoro),
        timer: sanitizeTimerChannel(parsed.timer),
        soundEnabled: parsed.soundEnabled !== false
      }
    }
    const rawV1 = localStorage.getItem(LEGACY_STORAGE_KEY)
    if (rawV1) {
      const legacy = JSON.parse(rawV1) as Record<string, unknown>
      const isTimer = legacy.mode === 'timer'
      return {
        pomodoro: sanitizePomodoroChannel(
          isTimer
            ? {
                presetId: legacy.presetId as PomodoroPresetId,
                customFocusMin: legacy.customFocusMin as number,
                customBreakMin: legacy.customBreakMin as number,
                phase: legacy.phase as PomodoroPhase,
                completedSessions: legacy.completedSessions as number
              }
            : (legacy as Partial<StoredPomodoroChannel>)
        ),
        timer: sanitizeTimerChannel(
          isTimer
            ? {
                minutes: legacy.simpleTimerMin as number,
                running: legacy.running as boolean,
                endAt: legacy.endAt as number | null,
                remainingMs: legacy.remainingMs as number
              }
            : { minutes: legacy.simpleTimerMin as number }
        ),
        soundEnabled: legacy.soundEnabled !== false
      }
    }
    return fallback
  } catch {
    return fallback
  }
}

function playCompletionChime(isFocusOrTimer: boolean): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    // Three gentle chimes synced with the 3x 550ms blink (~1.65s total).
    const pulseOffsets = [0, 0.55, 1.1]
    const pair = isFocusOrTimer ? [587.33, 880] : [659.25, 523.25]
    pulseOffsets.forEach((pulseStart) => {
      pair.forEach((freq, idx) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.value = freq
        const start = ctx.currentTime + pulseStart + idx * 0.14
        gain.gain.setValueAtTime(0.0001, start)
        gain.gain.exponentialRampToValueAtTime(0.08, start + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.36)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(start)
        osc.stop(start + 0.38)
      })
    })
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined)
    }, 2000)
  } catch {
    // Ignore audio policy restrictions.
  }
}

export function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000))
  const hours = Math.floor(totalSec / 3600)
  const min = Math.floor((totalSec % 3600) / 60)
  const sec = totalSec % 60
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
  }
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

export interface PomodoroStateView extends StoredPomodoroChannel {
  totalMs: number
  isPaused: boolean
}

export interface SimpleTimerStateView extends StoredTimerChannel {
  totalMs: number
  isPaused: boolean
}

export interface PomodoroController {
  pomodoro: PomodoroStateView
  timer: SimpleTimerStateView
  anyRunning: boolean
  anyPaused: boolean
  soundEnabled: boolean
  justFinished: boolean
  lastFinishedKind: TimerKind | null
  finishSeq: number
  startOrPausePomodoro: () => void
  resetPomodoro: () => void
  skipPomodoroPhase: () => void
  selectPomodoroPhase: (phase: PomodoroPhase) => void
  selectPomodoroPreset: (presetId: PomodoroPresetId) => void
  setCustomIntervals: (focusMin: number, breakMin: number) => void
  startOrPauseTimer: () => void
  resetTimer: () => void
  setSimpleTimerMinutes: (minutes: number) => void
  setSimpleTimerDuration: (hours: number, minutes: number, seconds: number) => void
  toggleSound: () => void
  clearFinishedFlag: () => void
}

export function usePomodoro(): PomodoroController {
  const [state, setState] = useState<StoredCombinedState>(() => loadInitialState())
  const [justFinished, setJustFinished] = useState(false)
  const [finishInfo, setFinishInfo] = useState<{ kind: TimerKind | null; seq: number }>({
    kind: null,
    seq: 0
  })

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
      // Ignore storage errors.
    }
  }, [state])

  useEffect(() => {
    const onStorage = (event: StorageEvent): void => {
      if (event.key !== STORAGE_KEY || !event.newValue) return
      try {
        const parsed = JSON.parse(event.newValue) as Partial<StoredCombinedState>
        const next: StoredCombinedState = {
          pomodoro: sanitizePomodoroChannel(parsed.pomodoro),
          timer: sanitizeTimerChannel(parsed.timer),
          soundEnabled: parsed.soundEnabled !== false
        }
        setState((prev) =>
          JSON.stringify(prev) === JSON.stringify(next) ? prev : next
        )
      } catch {
        // Ignore malformed storage payload.
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => {
    if (!state.pomodoro.running && !state.timer.running) return

    const tick = (): void => {
      const now = Date.now()
      setState((prev) => {
        let nextPomodoro = prev.pomodoro
        let nextTimer = prev.timer
        let finishedChimeFocus: boolean | null = null
        let finishedKind: TimerKind | null = null

        if (prev.pomodoro.running && prev.pomodoro.endAt !== null) {
          const left = prev.pomodoro.endAt - now
          if (left > 0) {
            nextPomodoro = { ...prev.pomodoro, remainingMs: left }
          } else {
            finishedChimeFocus = prev.pomodoro.phase === 'focus'
            finishedKind = 'pomodoro'
            const nextCompleted =
              prev.pomodoro.phase === 'focus'
                ? prev.pomodoro.completedSessions + 1
                : prev.pomodoro.completedSessions
            const nextPhase: PomodoroPhase =
              prev.pomodoro.phase === 'focus'
                ? nextCompleted % 4 === 0
                  ? 'longBreak'
                  : 'break'
                : 'focus'
            const updated: StoredPomodoroChannel = {
              ...prev.pomodoro,
              phase: nextPhase,
              running: false,
              endAt: null,
              remainingMs: 0,
              completedSessions: nextCompleted
            }
            updated.remainingMs = getPomodoroDurationMs(updated)
            nextPomodoro = updated
          }
        }

        if (prev.timer.running && prev.timer.endAt !== null) {
          const left = prev.timer.endAt - now
          if (left > 0) {
            nextTimer = { ...prev.timer, remainingMs: left }
          } else {
            if (finishedChimeFocus === null) finishedChimeFocus = true
            finishedKind = 'timer'
            nextTimer = {
              ...prev.timer,
              running: false,
              endAt: null,
              remainingMs: getTimerDurationMs(
                prev.timer.hours,
                prev.timer.minutes,
                prev.timer.seconds
              ),
              runTotalMs: null
            }
          }
        }

        if (finishedChimeFocus !== null) {
          if (prev.soundEnabled) playCompletionChime(finishedChimeFocus)
          setJustFinished(true)
          if (finishedKind) {
            const kind = finishedKind
            setFinishInfo((info) => ({ kind, seq: info.seq + 1 }))
          }
        }

        if (nextPomodoro === prev.pomodoro && nextTimer === prev.timer) return prev
        return {
          ...prev,
          pomodoro: nextPomodoro,
          timer: nextTimer
        }
      })
    }

    tick()
    const interval = window.setInterval(tick, 250)
    return () => window.clearInterval(interval)
  }, [state.pomodoro.endAt, state.pomodoro.running, state.timer.endAt, state.timer.running])

  useEffect(() => {
    if (!justFinished) return
    const timer = window.setTimeout(() => setJustFinished(false), 1750)
    return () => window.clearTimeout(timer)
  }, [justFinished])

  const startOrPausePomodoro = useCallback(() => {
    setJustFinished(false)
    setState((prev) => {
      const p = prev.pomodoro
      if (p.running && p.endAt !== null) {
        return {
          ...prev,
          pomodoro: {
            ...p,
            running: false,
            endAt: null,
            remainingMs: Math.max(1000, p.endAt - Date.now())
          }
        }
      }
      const duration = p.remainingMs > 0 ? p.remainingMs : getPomodoroDurationMs(p)
      return {
        ...prev,
        pomodoro: {
          ...p,
          running: true,
          endAt: Date.now() + duration,
          remainingMs: duration
        }
      }
    })
  }, [])

  const resetPomodoro = useCallback(() => {
    setJustFinished(false)
    setState((prev) => ({
      ...prev,
      pomodoro: {
        ...prev.pomodoro,
        running: false,
        endAt: null,
        remainingMs: getPomodoroDurationMs(prev.pomodoro)
      }
    }))
  }, [])

  const skipPomodoroPhase = useCallback(() => {
    setJustFinished(false)
    setState((prev) => {
      const nextPhase: PomodoroPhase = prev.pomodoro.phase === 'focus' ? 'break' : 'focus'
      const next: StoredPomodoroChannel = {
        ...prev.pomodoro,
        phase: nextPhase,
        running: false,
        endAt: null
      }
      next.remainingMs = getPomodoroDurationMs(next)
      return { ...prev, pomodoro: next }
    })
  }, [])

  const selectPomodoroPhase = useCallback((phase: PomodoroPhase) => {
    setJustFinished(false)
    setState((prev) => {
      const next: StoredPomodoroChannel = {
        ...prev.pomodoro,
        phase,
        running: false,
        endAt: null
      }
      next.remainingMs = getPomodoroDurationMs(next)
      return { ...prev, pomodoro: next }
    })
  }, [])

  const selectPomodoroPreset = useCallback((presetId: PomodoroPresetId) => {
    setJustFinished(false)
    setState((prev) => {
      const next: StoredPomodoroChannel = {
        ...prev.pomodoro,
        presetId,
        phase: 'focus',
        running: false,
        endAt: null
      }
      next.remainingMs = getPomodoroDurationMs(next)
      return { ...prev, pomodoro: next }
    })
  }, [])

  const setCustomIntervals = useCallback((focusMin: number, breakMin: number) => {
    setJustFinished(false)
    setState((prev) => {
      const next: StoredPomodoroChannel = {
        ...prev.pomodoro,
        presetId: 'custom',
        customFocusMin: clampInt(focusMin, 1, 180),
        customBreakMin: clampInt(breakMin, 1, 60)
      }
      if (!next.running) {
        next.remainingMs = getPomodoroDurationMs(next)
      }
      return { ...prev, pomodoro: next }
    })
  }, [])

  const startOrPauseTimer = useCallback(() => {
    setJustFinished(false)
    setState((prev) => {
      const t = prev.timer
      if (t.running && t.endAt !== null) {
        return {
          ...prev,
          timer: {
            ...t,
            running: false,
            endAt: null,
            remainingMs: Math.max(1000, t.endAt - Date.now())
          }
        }
      }
      const duration =
        t.remainingMs > 0
          ? t.remainingMs
          : getTimerDurationMs(t.hours, t.minutes, t.seconds)
      return {
        ...prev,
        timer: {
          ...t,
          running: true,
          endAt: Date.now() + duration,
          remainingMs: duration,
          runTotalMs: t.runTotalMs ?? duration
        }
      }
    })
  }, [])

  const resetTimer = useCallback(() => {
    setJustFinished(false)
    setState((prev) => ({
      ...prev,
      timer: {
        ...prev.timer,
        running: false,
        endAt: null,
        remainingMs: getTimerDurationMs(prev.timer.hours, prev.timer.minutes, prev.timer.seconds),
        runTotalMs: null
      }
    }))
  }, [])

  const setSimpleTimerDuration = useCallback((hours: number, minutes: number, seconds: number) => {
    setJustFinished(false)
    const clampedHours = clampInt(hours, 0, 48)
    const clampedMin = clampInt(minutes, 0, 60)
    const clampedSec = clampInt(seconds, 0, 60)
    setState((prev) => ({
      ...prev,
      timer: {
        ...prev.timer,
        hours: clampedHours,
        minutes: clampedMin,
        seconds: clampedSec,
        ...(prev.timer.running
          ? {}
          : {
              remainingMs: getTimerDurationMs(clampedHours, clampedMin, clampedSec),
              runTotalMs: null
            })
      }
    }))
  }, [])

  const setSimpleTimerMinutes = useCallback(
    (minutes: number) => {
      setSimpleTimerDuration(0, minutes, 0)
    },
    [setSimpleTimerDuration]
  )

  const toggleSound = useCallback(() => {
    setState((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
  }, [])

  const clearFinishedFlag = useCallback(() => {
    setJustFinished(false)
  }, [])

  const pomodoroTotalMs = getPomodoroDurationMs(state.pomodoro)
  const pomodoroIsPaused = !state.pomodoro.running && state.pomodoro.remainingMs < pomodoroTotalMs
  const timerTotalMs =
    state.timer.runTotalMs ??
    getTimerDurationMs(state.timer.hours, state.timer.minutes, state.timer.seconds)
  const timerIsPaused = !state.timer.running && state.timer.remainingMs < timerTotalMs

  return {
    pomodoro: {
      ...state.pomodoro,
      totalMs: pomodoroTotalMs,
      isPaused: pomodoroIsPaused
    },
    timer: {
      ...state.timer,
      totalMs: timerTotalMs,
      isPaused: timerIsPaused
    },
    anyRunning: state.pomodoro.running || state.timer.running,
    anyPaused: pomodoroIsPaused || timerIsPaused,
    soundEnabled: state.soundEnabled,
    justFinished,
    lastFinishedKind: finishInfo.kind,
    finishSeq: finishInfo.seq,
    startOrPausePomodoro,
    resetPomodoro,
    skipPomodoroPhase,
    selectPomodoroPhase,
    selectPomodoroPreset,
    setCustomIntervals,
    startOrPauseTimer,
    resetTimer,
    setSimpleTimerMinutes,
    setSimpleTimerDuration,
    toggleSound,
    clearFinishedFlag
  }
}
