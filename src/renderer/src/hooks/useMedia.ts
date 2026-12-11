import { useCallback, useEffect, useRef, useState } from 'react'
import type { MediaAction, MediaState } from '../../../shared/types'

const INITIAL_MEDIA_STATE: MediaState = {
  supported: true,
  volume: 100,
  muted: false,
  playing: false,
  hasSession: false,
  title: '',
  artist: ''
}

export function useMedia() {
  const [state, setState] = useState<MediaState>(INITIAL_MEDIA_STATE)
  const [draftVolume, setDraftVolume] = useState<number | null>(null)
  const throttleTimerRef = useRef<number | null>(null)
  const pendingVolumeRef = useRef<number | null>(null)

  useEffect(() => {
    let alive = true
    void window.widgetApi.media
      .getState()
      .then((next) => {
        if (alive) setState(next)
      })
      .catch(() => undefined)

    const unsubscribe = window.widgetApi.media.onUpdate((next) => {
      if (!alive) return
      setState(next)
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

  const sendAction = useCallback((action: MediaAction) => {
    void window.widgetApi.media
      .command(action)
      .then(setState)
      .catch(() => undefined)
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

  return {
    state,
    displayVolume: draftVolume ?? state.volume,
    sendAction,
    changeVolume,
    commitVolume
  }
}
