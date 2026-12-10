import { useCallback, useEffect, useState } from 'react'

export type PomodoroPhase = 'focus' | 'break' | 'longBreak'
export type PomodoroPresetId = '25-5' | '50-10' | '15-3'

export interface PomodoroPreset {
  id: PomodoroPresetId
  label: string
  focusMin: number
  breakMin: number
  longBreakMin: number
}

export const POMODORO_PRESETS: Record<PomodoroPresetId, PomodoroPreset> = {
  '25-5': { id: '25-5', label: '25 / 5', focusMin: 25, breakMin: 5, longBreakMin: 15 },
  '50-10': { id: '50-10', label: '50 / 10', focusMin: 50, breakMin: 10, longBreakMin: 20 },
  '15-3': { id: '15-3', label: '15 / 3', focusMin: 15, breakMin: 3, longBreakMin: 10 }
}

interface StoredPomodoroState {
  presetId: PomodoroPresetId
  phase: PomodoroPhase
  running: boolean
  endAt: number | null
  remainingMs: number
  completedSessions: number
  soundEnabled: boolean
}

const STORAGE_KEY = 'pulse:pomodoro-v1'

function getPhaseDurationMs(presetId: PomodoroPresetId, phase: PomodoroPhase): number {
  const preset = POMODORO_PRESETS[presetId] ?? POMODORO_PRESETS['25-5']
  if (phase === 'focus') return preset.focusMin * 60_000
  if (phase === 'longBreak') return preset.longBreakMin * 60_000
  return preset.breakMin * 60_000
}

function loadInitialState(): StoredPomodoroState {
  const defaultDuration = getPhaseDurationMs('25-5', 'focus')
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return {
        presetId: '25-5',
        phase: 'focus',
        running: false,
        endAt: null,
        remainingMs: defaultDuration,
        completedSessions: 0,
        soundEnabled: true
      }
    }
    const parsed = JSON.parse(raw) as Partial<StoredPomodoroState>
    const presetId: PomodoroPresetId =
      parsed.presetId && parsed.presetId in POMODORO_PRESETS ? parsed.presetId : '25-5'
    const phase: PomodoroPhase =
      parsed.phase === 'focus' || parsed.phase === 'break' || parsed.phase === 'longBreak'
        ? parsed.phase
        : 'focus'
    const fallbackMs = getPhaseDurationMs(presetId, phase)
    const remainingMs =
      typeof parsed.remainingMs === 'number' && parsed.remainingMs > 0
        ? parsed.remainingMs
        : fallbackMs
    const running = Boolean(parsed.running) && typeof parsed.endAt === 'number'
    const endAt = running && typeof parsed.endAt === 'number' ? parsed.endAt : null
    const liveRemaining = endAt ? Math.max(0, endAt - Date.now()) : remainingMs

    if (running && liveRemaining === 0) {
      return {
        presetId,
        phase,
        running: false,
        endAt: null,
        remainingMs: fallbackMs,
        completedSessions:
          typeof parsed.completedSessions === 'number' ? Math.max(0, parsed.completedSessions) : 0,
        soundEnabled: parsed.soundEnabled !== false
      }
    }

    return {
      presetId,
      phase,
      running,
      endAt,
      remainingMs: liveRemaining,
      completedSessions:
        typeof parsed.completedSessions === 'number' ? Math.max(0, parsed.completedSessions) : 0,
      soundEnabled: parsed.soundEnabled !== false
    }
  } catch {
    return {
      presetId: '25-5',
      phase: 'focus',
      running: false,
      endAt: null,
      remainingMs: defaultDuration,
      completedSessions: 0,
      soundEnabled: true
    }
  }
}

function playCompletionChime(phase: PomodoroPhase): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const notes = phase === 'focus' ? [523.25, 659.25, 783.99] : [659.25, 523.25]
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
  presetId: PomodoroPresetId
  phase: PomodoroPhase
  running: boolean
  isPaused: boolean
  remainingMs: number
  totalMs: number
  completedSessions: number
  soundEnabled: boolean
  justFinished: boolean
  startOrPause: () => void
  reset: () => void
  skipPhase: () => void
  selectPhase: (phase: PomodoroPhase) => void
  selectPreset: (presetId: PomodoroPresetId) => void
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
          playCompletionChime(prev.phase)
        }
        setJustFinished(true)

        const nextCompleted =
          prev.phase === 'focus' ? prev.completedSessions + 1 : prev.completedSessions
        const nextPhase: PomodoroPhase =
          prev.phase === 'focus'
            ? nextCompleted % 4 === 0
              ? 'longBreak'
              : 'break'
            : 'focus'
        return {
          ...prev,
          phase: nextPhase,
          running: false,
          endAt: null,
          remainingMs: getPhaseDurationMs(prev.presetId, nextPhase),
          completedSessions: nextCompleted
        }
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
      const duration =
        prev.remainingMs > 0 ? prev.remainingMs : getPhaseDurationMs(prev.presetId, prev.phase)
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
      remainingMs: getPhaseDurationMs(prev.presetId, prev.phase)
    }))
  }, [])

  const skipPhase = useCallback(() => {
    setJustFinished(false)
    setState((prev) => {
      const nextPhase: PomodoroPhase = prev.phase === 'focus' ? 'break' : 'focus'
      return {
        ...prev,
        phase: nextPhase,
        running: false,
        endAt: null,
        remainingMs: getPhaseDurationMs(prev.presetId, nextPhase)
      }
    })
  }, [])

  const selectPhase = useCallback((phase: PomodoroPhase) => {
    setJustFinished(false)
    setState((prev) => ({
      ...prev,
      phase,
      running: false,
      endAt: null,
      remainingMs: getPhaseDurationMs(prev.presetId, phase)
    }))
  }, [])

  const selectPreset = useCallback((presetId: PomodoroPresetId) => {
    setJustFinished(false)
    setState((prev) => ({
      ...prev,
      presetId,
      phase: 'focus',
      running: false,
      endAt: null,
      remainingMs: getPhaseDurationMs(presetId, 'focus')
    }))
  }, [])

  const toggleSound = useCallback(() => {
    setState((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
  }, [])

  const clearFinishedFlag = useCallback(() => {
    setJustFinished(false)
  }, [])

  const totalMs = getPhaseDurationMs(state.presetId, state.phase)
  const isPaused = !state.running && state.remainingMs < totalMs

  return {
    presetId: state.presetId,
    phase: state.phase,
    running: state.running,
    isPaused,
    remainingMs: state.remainingMs,
    totalMs,
    completedSessions: state.completedSessions,
    soundEnabled: state.soundEnabled,
    justFinished,
    startOrPause,
    reset,
    skipPhase,
    selectPhase,
    selectPreset,
    toggleSound,
    clearFinishedFlag
  }
}
