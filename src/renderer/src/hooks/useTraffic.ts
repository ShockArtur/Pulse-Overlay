import { useCallback, useEffect, useRef, useState } from 'react'
import type { TrafficData, TrafficLocation } from '../../../shared/types'
import { formatIpcError } from '../utils/format'

const CACHE_PREFIX = 'pulse:traffic:v1:'
const CACHE_TTL_MS = 5 * 60 * 1000
const TRAFFIC_REFRESH_MS = 10 * 60 * 1000

function cacheKey(location: TrafficLocation): string {
  return `${CACHE_PREFIX}${location.regionId}`
}

function readCache(location: TrafficLocation): TrafficData | null {
  try {
    const raw = localStorage.getItem(cacheKey(location))
    if (!raw) return null
    const parsed = JSON.parse(raw) as { cachedAt?: unknown; data?: unknown }
    if (
      typeof parsed.cachedAt !== 'number' ||
      Date.now() - parsed.cachedAt > CACHE_TTL_MS ||
      !parsed.data ||
      typeof parsed.data !== 'object'
    ) {
      return null
    }
    return parsed.data as TrafficData
  } catch {
    return null
  }
}

function writeCache(location: TrafficLocation, data: TrafficData): void {
  try {
    localStorage.setItem(cacheKey(location), JSON.stringify({ cachedAt: Date.now(), data }))
  } catch {
    // Ignore storage policy errors.
  }
}

export interface TrafficState {
  data: TrafficData | null
  loading: boolean
  refreshing: boolean
  error: string | null
  refresh: () => void
}

export function useTraffic(location: TrafficLocation): TrafficState {
  const [data, setData] = useState<TrafficData | null>(() => readCache(location))
  const [loading, setLoading] = useState(() => !readCache(location))
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const requestId = useRef(0)

  const load = useCallback(
    async (force = false) => {
      const local = readCache(location)
      if (!force && local) {
        setData(local)
        setLoading(false)
        setRefreshing(false)
        setError(null)
        return
      }

      const id = requestId.current + 1
      requestId.current = id
      if (!force) {
        setData(null)
        setLoading(true)
        setRefreshing(false)
      } else {
        setRefreshing(true)
      }
      setError(null)

      try {
        const next = await window.widgetApi.traffic.get(location)
        if (requestId.current !== id) return
        setData(next)
        writeCache(location, next)
      } catch (loadError) {
        if (requestId.current !== id) return
        setError(formatIpcError(loadError, 'Не удалось загрузить пробки'))
      } finally {
        if (requestId.current === id) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    },
    [location.regionId, location.name, location.subtitle, location.latitude, location.longitude]
  )

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(true), TRAFFIC_REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [load])

  return {
    data,
    loading,
    refreshing,
    error,
    refresh: () => {
      void load(true)
    }
  }
}
