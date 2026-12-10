import { useCallback, useEffect, useState } from 'react'

export type PomodoroMode = 'pomodoro' | 'timer'
export type PomodoroPhase = 'focus' | 'break' | 'longBreak'
export type PomodoroPresetId = '25-5' | '50-10' | '15-3' | 'custom'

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

interface StoredPomodoroState {
  mode: PomodoroMode
  presetId: PomodoroPresetId
  customFocusMin: number
  customBreakMin: number
  simpleTimerMin: number
  phase: PomodoroPhase
  running: boolean
  endAt: number | null
  remainingMs: number
  completedSessions: number
  soundEnabled: boolean
}

const STORAGE_KEY = 'pulse:pomodoro-v1'

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, Math.round(value)))
}

function getPhaseDurationMs(state: Pick<StoredPomodoroState, 'mode' | 'presetId' | 'customFocusMin' | 'customBreakMin' | 'simpleTimerMin' | 'phase'>): number {
  if (state.mode === 'timer') {
    return clampInt(state.simpleTimerMin, 1, 300) * 60_000
  }
  if (state.presetId === 'custom') {
    const focusMin = clampInt(state.customFocusMin, 1, 180)
    const breakMin = clampInt(state.customBreakMin, 1, 60)
    if (state.phase === 'focus') return focusMin * 60_000
    if (state.phase === 'longBreak') return Math.min(60, breakMin * 3) * 60_000
    return breakMin * 60_000
  }
  const preset = POMODORO_PRESETS[state.presetId] ?? POMODORO_PRESETS['25-5']
  if (state.phase === 'focus') return preset.focusMin * 60_000
  if (state.phase === 'longBreak') return preset.longBreakMin * 60_000
  return preset.breakMin * 60_000
}

function createDefaultState(): StoredPomodoroState {
  const base: StoredPomodoroState = {
    mode: 'pomodoro',
    presetId: '25-5',
    customFocusMin: 30,
    customBreakMin: 5,
    simpleTimerMin: 10,
    phase: 'focus',
    running: false,
    endAt: null,
    remainingMs: 25 * 60_000,
    completedSessions: 0,
    soundEnabled: true
  }
  return base
}

function loadInitialState(): StoredPomodoroState {
  const fallback = createDefaultState()
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<StoredPomodoroState>
    const mode: PomodoroMode = parsed.mode === 'timer' ? 'timer' : 'pomodoro'
    const presetId: PomodoroPresetId =
      parsed.presetId === 'custom' || (parsed.presetId && parsed.presetId in POMODORO_PRESETS)
        ? parsed.presetId
        : '25-5'
    const phase: PomodoroPhase =
      parsed.phase === 'focus' || parsed.phase === 'break' || parsed.phase === 'longBreak'
        ? parsed.phase
        : 'focus'
    const customFocusMin =
      typeof parsed.customFocusMin === 'number' ? clampInt(parsed.customFocusMin, 1, 180) : 30
    const customBreakMin =
      typeof parsed.customBreakMin === 'number' ? clampInt(parsed.customBreakMin, 1, 60) : 5
    const simpleTimerMin =
      typeof parsed.simpleTimerMin === 'number' ? clampInt(parsed.simpleTimerMin, 1, 300) : 10

    const nextBase: StoredPomodoroState = {
      mode,
      presetId,
      customFocusMin,
      customBreakMin,
      simpleTimerMin,
      phase,
      running: false,
      endAt: null,
      remainingMs: 0,
      completedSessions:
        typeof parsed.completedSessions === 'number' ? Math.max(0, parsed.completedSessions) : 0,
      soundEnabled: parsed.soundEnabled !== false
    }
    const fallbackMs = getPhaseDurationMs(nextBase)
    const remainingMs =
      typeof parsed.remainingMs === 'number' && parsed.remainingMs > 0
        ? parsed.remainingMs
        : fallbackMs
    const running = Boolean(parsed.running) && typeof parsed.endAt === 'number'
    const endAt = running && typeof parsed.endAt === 'number' ? parsed.endAt : null
    const liveRemaining = endAt ? Math.max(0, endAt - Date.now()) : remainingMs

    if (running && liveRemaining === 0) {
      return {
        ...nextBase,
        running: false,
        endAt: null,
        remainingMs: fallbackMs
      }
    }

    return {
      ...nextBase,
      running,
      endAt,
      remainingMs: liveRemaining
    }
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
    const notes = isFocusOrTimer ? [523.25, 659.25, 783.99] : [659.25, 523.25]
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      const start = ctx.currentTime + idx * 0.14
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.35)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + 0.38)
    })
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined)
    }, 1200)
  } catch {
    // Ignore audio policy restrictions.
  }
}

export function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000))
  const min = Math.floor(totalSec / 60)
  const sec = totalSec % 60
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

export interface PomodoroController {
  mode: PomodoroMode
  presetId: PomodoroPresetId
  customFocusMin: number
  customBreakMin: number
  simpleTimerMin: number
  phase: PomodoroPhase
  running: boolean
  isPaused: boolean
  remainingMs: number
  totalMs: number
  completedSessions: number
  soundEnabled: boolean
  justFinished: boolean
  setMode: (mode: PomodoroMode) => void
  startOrPause: () => void
  reset: () => void
  skipPhase: () => void
  selectPhase: (phase: PomodoroPhase) => void
  selectPreset: (presetId: PomodoroPresetId) => void
  setCustomIntervals: (focusMin: number, breakMin: number) => void
  setSimpleTimerMinutes: (minutes: number) => void
  toggleSound: () => void
  clearFinishedFlag: () => void
}

export function usePomodoro(): PomodoroController {
  const [state, setState] = useState<StoredPomodoroState>(() => loadInitialState())
  const [justFinished, setJustFinished] = useState(false)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
      // Ignore storage errors.
    }
  }, [state])

  useEffect(() => {
    if (!state.running || state.endAt === null) return
    const tick = (): void => {
      const now = Date.now()
      setState((prev) => {
        if (!prev.running || prev.endAt === null) return prev
        const left = prev.endAt - now
        if (left > 0) {
          return { ...prev, remainingMs: left }
        }

        if (prev.soundEnabled) {
          playCompletionChime(prev.mode === 'timer' || prev.phase === 'focus')
        }
        setJustFinished(true)

        if (prev.mode === 'timer') {
          return {
            ...prev,
            running: false,
            endAt: null,
            remainingMs: getPhaseDurationMs(prev)
          }
        }

        const nextCompleted =
          prev.phase === 'focus' ? prev.completedSessions + 1 : prev.completedSessions
        const nextPhase: PomodoroPhase =
          prev.phase === 'focus'
            ? nextCompleted % 4 === 0
              ? 'longBreak'
              : 'break'
            : 'focus'
        const updated: StoredPomodoroState = {
          ...prev,
          phase: nextPhase,
          running: false,
          endAt: null,
          remainingMs: 0,
          completedSessions: nextCompleted
        }
        updated.remainingMs = getPhaseDurationMs(updated)
        return updated
      })
    }

    tick()
    const timer = window.setInterval(tick, 250)
    return () => window.clearInterval(timer)
  }, [state.endAt, state.running])

  useEffect(() => {
    if (!justFinished) return
    const timer = window.setTimeout(() => setJustFinished(false), 6000)
    return () => window.clearTimeout(timer)
  }, [justFinished])

  const setMode = useCallback((mode: PomodoroMode) => {
    setJustFinished(false)
    setState((prev) => {
      const next: StoredPomodoroState = {
        ...prev,
        mode,
        running: false,
        endAt: null
      }
      next.remainingMs = getPhaseDurationMs(next)
      return next
    })
  }, [])

  const startOrPause = useCallback(() => {
    setJustFinished(false)
    setState((prev) => {
      if (prev.running && prev.endAt !== null) {
        return {
          ...prev,
          running: false,
          endAt: null,
          remainingMs: Math.max(1000, prev.endAt - Date.now())
        }
      }
      const duration = prev.remainingMs > 0 ? prev.remainingMs : getPhaseDurationMs(prev)
      return {
        ...prev,
        running: true,
        endAt: Date.now() + duration,
        remainingMs: duration
      }
    })
  }, [])

  const reset = useCallback(() => {
    setJustFinished(false)
    setState((prev) => ({
      ...prev,
      running: false,
      endAt: null,
      remainingMs: getPhaseDurationMs(prev)
    }))
  }, [])

  const skipPhase = useCallback(() => {
    setJustFinished(false)
    setState((prev) => {
      if (prev.mode === 'timer') {
        return {
          ...prev,
          running: false,
          endAt: null,
          remainingMs: getPhaseDurationMs(prev)
        }
      }
      const nextPhase: PomodoroPhase = prev.phase === 'focus' ? 'break' : 'focus'
      const next: StoredPomodoroState = {
        ...prev,
        phase: nextPhase,
        running: false,
        endAt: null
      }
      next.remainingMs = getPhaseDurationMs(next)
      return next
    })
  }, [])

  const selectPhase = useCallback((phase: PomodoroPhase) => {
    setJustFinished(false)
    setState((prev) => {
      const next: StoredPomodoroState = {
        ...prev,
        phase,
        running: false,
        endAt: null
      }
      next.remainingMs = getPhaseDurationMs(next)
      return next
    })
  }, [])

  const selectPreset = useCallback((presetId: PomodoroPresetId) => {
    setJustFinished(false)
    setState((prev) => {
      const next: StoredPomodoroState = {
        ...prev,
        mode: 'pomodoro',
        presetId,
        phase: 'focus',
        running: false,
        endAt: null
      }
      next.remainingMs = getPhaseDurationMs(next)
      return next
    })
  }, [])

  const setCustomIntervals = useCallback((focusMin: number, breakMin: number) => {
    setJustFinished(false)
    setState((prev) => {
      const next: StoredPomodoroState = {
        ...prev,
        mode: 'pomodoro',
        presetId: 'custom',
        customFocusMin: clampInt(focusMin, 1, 180),
        customBreakMin: clampInt(breakMin, 1, 60),
        running: false,
        endAt: null
      }
      next.remainingMs = getPhaseDurationMs(next)
      return next
    })
  }, [])

  const setSimpleTimerMinutes = useCallback((minutes: number) => {
    setJustFinished(false)
    setState((prev) => {
      const next: StoredPomodoroState = {
        ...prev,
        mode: 'timer',
        simpleTimerMin: clampInt(minutes, 1, 300),
        running: false,
        endAt: null
      }
      next.remainingMs = getPhaseDurationMs(next)
      return next
    })
  }, [])

  const toggleSound = useCallback(() => {
    setState((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
  }, [])

  const clearFinishedFlag = useCallback(() => {
    setJustFinished(false)
  }, [])

  const totalMs = getPhaseDurationMs(state)
  const isPaused = !state.running && state.remainingMs < totalMs

  return {
    mode: state.mode,
    presetId: state.presetId,
    customFocusMin: state.customFocusMin,
    customBreakMin: state.customBreakMin,
    simpleTimerMin: state.simpleTimerMin,
    phase: state.phase,
    running: state.running,
    isPaused,
    remainingMs: state.remainingMs,
    totalMs,
    completedSessions: state.completedSessions,
    soundEnabled: state.soundEnabled,
    justFinished,
    setMode,
    startOrPause,
    reset,
    skipPhase,
    selectPhase,
    selectPreset,
    setCustomIntervals,
    setSimpleTimerMinutes,
    toggleSound,
    clearFinishedFlag
  }
}
