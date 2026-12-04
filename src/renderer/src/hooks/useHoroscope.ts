import { useCallback, useEffect, useRef, useState } from 'react'
import type { HoroscopeResult, ZodiacSign } from '../../../shared/types'
import { HOROSCOPE_TTL_MS } from '../../../shared/defaults'
import { FALLBACK_HOROSCOPES } from '../data/fallbackHoroscopes'
import { localDateKey } from '../utils/format'

const CACHE_PREFIX = 'pulse:horoscope:v2:'
const CHECK_INTERVAL_MS = 30 * 60 * 1000
const DAILY_REFRESH_HOUR = 6

interface CacheEntry {
  data: HoroscopeResult
  cachedAt: number
}

interface HoroscopeState {
  data: HoroscopeResult | null
  loading: boolean
  fromCache: boolean
  warning: string | null
  error: string | null
}

function cacheKey(sign: ZodiacSign): string {
  return `${CACHE_PREFIX}${sign}`
}

function readCache(sign: ZodiacSign): CacheEntry | null {
  try {
    const raw = localStorage.getItem(cacheKey(sign))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<CacheEntry>
    if (
      !parsed ||
      typeof parsed.cachedAt !== 'number' ||
      !parsed.data ||
      parsed.data.sign !== sign ||
      // Only the Russian Europa Plus provider may be served from cache.
      parsed.data.provider !== 'europaplus' ||
      typeof parsed.data.text !== 'string' ||
      typeof parsed.data.date !== 'string'
    ) {
      return null
    }
    return parsed as CacheEntry
  } catch {
    return null
  }
}

function writeCache(sign: ZodiacSign, data: HoroscopeResult): void {
  if (data.provider !== 'europaplus') return
  try {
    localStorage.setItem(cacheKey(sign), JSON.stringify({ data, cachedAt: Date.now() }))
  } catch {
    // Storage may be disabled by policy; the widget still works without cache.
  }
}

/**
 * A cache entry is valid for 24h, but also has to belong to the current local
 * day and be fetched after the morning refresh cutoff. This avoids showing a
 * prediction fetched just after midnight for the whole next day.
 */
function isCacheFresh(entry: CacheEntry | null): boolean {
  if (!entry) return false
  const now = Date.now()
  if (now - entry.cachedAt >= HOROSCOPE_TTL_MS) return false
  if (entry.data.date !== localDateKey()) return false

  const morningCutoff = new Date()
  morningCutoff.setHours(DAILY_REFRESH_HOUR, 0, 0, 0)
  if (now >= morningCutoff.getTime() && entry.cachedAt < morningCutoff.getTime()) return false
  return true
}

function describeError(error: unknown): string {
  if (!(error instanceof Error)) return 'Не удалось получить гороскоп'
  return error.message.replace(/^Error invoking remote method '[^']+':\s*/i, '')
}

function fallbackResult(sign: ZodiacSign): HoroscopeResult {
  return {
    sign,
    date: localDateKey(),
    text: FALLBACK_HOROSCOPES[sign],
    source: 'fallback',
    provider: 'fallback',
    fetchedAt: new Date().toISOString()
  }
}

export function useHoroscope(sign: ZodiacSign) {
  useEffect(() => {
    try {
      for (let index = localStorage.length - 1; index >= 0; index -= 1) {
        const key = localStorage.key(index)
        if (key?.startsWith('pulse:horoscope:v1:')) localStorage.removeItem(key)
      }
    } catch {
      // Ignore storage policy errors.
    }
  }, [])

  const [state, setState] = useState<HoroscopeState>({
    data: null,
    loading: true,
    fromCache: false,
    warning: null,
    error: null
  })
  const [requestToken, setRequestToken] = useState(0)
  const forceRefresh = useRef(false)

  useEffect(() => {
    let alive = true
    const cached = readCache(sign)
    const cacheFresh = isCacheFresh(cached)
    const shouldFetch = forceRefresh.current || !cacheFresh
    forceRefresh.current = false

    setState({
      data: cacheFresh && cached ? cached.data : (cached?.data ?? null),
      loading: shouldFetch,
      fromCache: Boolean(cacheFresh),
      warning: null,
      error: null
    })

    if (!shouldFetch) return () => {
      alive = false
    }

    const load = async (): Promise<void> => {
      try {
        const result = await window.widgetApi.horoscope.fetch(sign)
        if (!alive) return
        writeCache(sign, result)
        setState({
          data: result,
          loading: false,
          fromCache: false,
          warning: null,
          error: null
        })
      } catch (loadError) {
        if (!alive) return
        const message = describeError(loadError)
        if (cached) {
          setState({
            data: cached.data,
            loading: false,
            fromCache: true,
            warning: `Не удалось обновить прогноз: ${message}. Показан кэш.`,
            error: null
          })
        } else {
          setState({
            data: fallbackResult(sign),
            loading: false,
            fromCache: false,
            warning: `API недоступен: ${message}. Показан локальный резерв.`,
            error: null
          })
        }
      }
    }

    void load()
    return () => {
      alive = false
    }
  }, [sign, requestToken])

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!isCacheFresh(readCache(sign))) setRequestToken((value) => value + 1)
    }, CHECK_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [sign])

  const refresh = useCallback(() => {
    forceRefresh.current = true
    setRequestToken((value) => value + 1)
  }, [])

  return { ...state, refresh }
}
