import { useCallback, useEffect, useRef, useState } from 'react'
import type { WeatherData, WeatherLocation } from '../../../shared/types'

const CACHE_PREFIX = 'pulse:weather:v1:'
const CACHE_TTL_MS = 10 * 60 * 1000
const WEATHER_REFRESH_MS = 15 * 60 * 1000

function cacheKey(location: WeatherLocation): string {
  return `${CACHE_PREFIX}${location.latitude.toFixed(3)},${location.longitude.toFixed(3)}`
}

function readCache(location: WeatherLocation): WeatherData | null {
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
    return parsed.data as WeatherData
  } catch {
    return null
  }
}

function writeCache(location: WeatherLocation, data: WeatherData): void {
  try {
    localStorage.setItem(cacheKey(location), JSON.stringify({ cachedAt: Date.now(), data }))
  } catch {
    // Storage may be disabled by policy; the block still works online.
  }
}

function errorMessage(error: unknown): string {
  if (!(error instanceof Error)) return 'Не удалось загрузить погоду'
  return error.message.replace(/^Error invoking remote method '[^']+':\s*/i, '')
}

export interface WeatherState {
  data: WeatherData | null
  loading: boolean
  refreshing: boolean
  error: string | null
  refresh: () => void
}

export function useWeather(location: WeatherLocation): WeatherState {
  const [data, setData] = useState<WeatherData | null>(() => readCache(location))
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
        const next = await window.widgetApi.weather.get(location)
        if (requestId.current !== id) return
        setData(next)
        writeCache(location, next)
      } catch (loadError) {
        if (requestId.current !== id) return
        setError(errorMessage(loadError))
      } finally {
        if (requestId.current === id) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    },
    [location.latitude, location.longitude, location.name, location.country, location.admin1]
  )

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(true), WEATHER_REFRESH_MS)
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
