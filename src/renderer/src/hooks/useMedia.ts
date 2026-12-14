import { useCallback, useEffect, useRef, useState } from 'react'
import type { MediaAction, MediaState } from '../../../shared/types'

const INITIAL_MEDIA_STATE: MediaState = {
  supported: true,
  volume: 100,
  muted: false,
  playing: false,
  hasSession: false,
  title: '',
  artist: '',
  positionSec: 0,
  durationSec: 0,
  updatedAtMs: 0
}

function computeLivePosition(state: MediaState, nowMs: number): number {
  if (state.durationSec <= 0) return 0
  if (!state.playing || state.updatedAtMs <= 0) {
    return Math.min(state.durationSec, Math.max(0, state.positionSec))
  }
  const elapsed = Math.max(0, (nowMs - state.updatedAtMs) / 1000)
  return Math.min(state.durationSec, Math.max(0, state.positionSec + elapsed))
}

export function useMedia() {
  const [state, setState] = useState<MediaState>(INITIAL_MEDIA_STATE)
  const [draftVolume, setDraftVolume] = useState<number | null>(null)
  const [draftPositionSec, setDraftPositionSec] = useState<number | null>(null)
  const [nowMs, setNowMs] = useState<number>(() => Date.now())
  const throttleTimerRef = useRef<number | null>(null)
  const pendingVolumeRef = useRef<number | null>(null)

  useEffect(() => {
    let alive = true
    void window.widgetApi.media
      .getState()
      .then((next) => {
        if (alive) {
          setState(next)
          setNowMs(Date.now())
        }
      })
      .catch(() => undefined)

    const unsubscribe = window.widgetApi.media.onUpdate((next) => {
      if (!alive) return
      setState(next)
      setNowMs(Date.now())
      setDraftVolume((prev) => (prev !== null && prev === next.volume ? null : prev))
    })

    return () => {
      alive = false
      unsubscribe()
      if (throttleTimerRef.current !== null) {
        window.clearTimeout(throttleTimerRef.current)
        throttleTimerRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    if (!state.playing || state.durationSec <= 0) return
    const timer = window.setInterval(() => {
      setNowMs(Date.now())
    }, 500)
    return () => window.clearInterval(timer)
  }, [state.durationSec, state.playing])

  const sendAction = useCallback((action: MediaAction) => {
    void window.widgetApi.media
      .command(action)
      .then((next) => {
        setState(next)
        setNowMs(Date.now())
      })
      .catch(() => undefined)
  }, [])

  const focusSource = useCallback(() => {
    void window.widgetApi.media.focusSource().catch(() => undefined)
  }, [])

  const flushVolume = useCallback((volume: number) => {
    void window.widgetApi.media
      .setVolume(volume)
      .then(setState)
      .catch(() => undefined)
  }, [])

  const changeVolume = useCallback(
    (rawVolume: number) => {
      const clamped = Math.min(100, Math.max(0, Math.round(rawVolume)))
      setDraftVolume(clamped)
      pendingVolumeRef.current = clamped
      if (throttleTimerRef.current !== null) return
      throttleTimerRef.current = window.setTimeout(() => {
        throttleTimerRef.current = null
        if (pendingVolumeRef.current !== null) {
          const val = pendingVolumeRef.current
          pendingVolumeRef.current = null
          flushVolume(val)
        }
      }, 45)
    },
    [flushVolume]
  )

  const commitVolume = useCallback(
    (rawVolume: number) => {
      const clamped = Math.min(100, Math.max(0, Math.round(rawVolume)))
      if (throttleTimerRef.current !== null) {
        window.clearTimeout(throttleTimerRef.current)
        throttleTimerRef.current = null
      }
      pendingVolumeRef.current = null
      setDraftVolume(null)
      flushVolume(clamped)
    },
    [flushVolume]
  )

  const changeSeek = useCallback(
    (rawSec: number) => {
      const maxSec = state.durationSec > 0 ? state.durationSec : 0
      const clamped = Math.min(maxSec, Math.max(0, rawSec))
      setDraftPositionSec(clamped)
    },
    [state.durationSec]
  )

  const commitSeek = useCallback(
    (rawSec: number) => {
      const maxSec = state.durationSec > 0 ? state.durationSec : 0
      const clamped = Math.min(maxSec, Math.max(0, rawSec))
      setDraftPositionSec(null)
      void window.widgetApi.media
        .seek(clamped)
        .then((next) => {
          setState(next)
          setNowMs(Date.now())
        })
        .catch(() => undefined)
    },
    [state.durationSec]
  )

  const livePositionSec = computeLivePosition(state, nowMs)

  return {
    state,
    displayVolume: draftVolume ?? state.volume,
    displayPositionSec: draftPositionSec ?? livePositionSec,
    sendAction,
    focusSource,
    changeVolume,
    commitVolume,
    changeSeek,
    commitSeek
  }
}
