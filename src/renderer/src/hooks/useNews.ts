import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { NewsFeedError, NewsItem, NewsPriority } from '../../../shared/types'
import { DEFAULT_NEWS_REFRESH_SEC } from '../../../shared/defaults'
import { formatIpcError } from '../utils/format'

export function useNews(
  feeds: string[],
  limit = 5,
  refreshSec = DEFAULT_NEWS_REFRESH_SEC,
  priorities: Record<string, NewsPriority> = {}
) {
  const feedKey = feeds.join('\n')
  const feedList = useMemo(() => (feedKey ? feedKey.split('\n') : []), [feedKey])
  const priorityKey = JSON.stringify(priorities)
  const priorityMap = useMemo(
    () => (priorityKey ? (JSON.parse(priorityKey) as Record<string, NewsPriority>) : {}),
    [priorityKey]
  )
  const [items, setItems] = useState<NewsItem[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [errors, setErrors] = useState<NewsFeedError[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fetchedAt, setFetchedAt] = useState<string | null>(null)
  const [refreshToken, setRefreshToken] = useState(0)
  const [clearedAt, setClearedAt] = useState<number | null>(null)
  const clearedAtRef = useRef<number | null>(null)
  const loadedOnce = useRef(false)
  const refreshMs = Math.max(5_000, refreshSec * 1000)

  useEffect(() => {
    let alive = true
    let timer: number | undefined

    const load = async (): Promise<void> => {
      if (loadedOnce.current) setRefreshing(true)
      else setLoading(true)
      setError(null)

      try {
        const result = await window.widgetApi.news.fetch(feedList, limit, priorityMap)
        if (!alive) return
        const cutoff = clearedAtRef.current
        if (cutoff !== null) {
          const freshItems = result.items.filter((item) => {
            const ts = Date.parse(item.publishedAt)
            return Number.isFinite(ts) && ts > cutoff
          })
          setItems(freshItems)
          setTotalCount(freshItems.length)
        } else {
          setItems(result.items)
          setTotalCount(result.totalCount)
        }
        setErrors(result.errors)
        setFetchedAt(result.fetchedAt)
      } catch (loadError) {
        if (!alive) return
        setError(formatIpcError(loadError, 'Не удалось загрузить новости'))
        setErrors([])
      } finally {
        if (alive) {
          loadedOnce.current = true
          setLoading(false)
          setRefreshing(false)
          timer = window.setTimeout(() => void load(), refreshMs)
        }
      }
    }

    void load()
    return () => {
      alive = false
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [feedList, limit, priorityMap, refreshMs, refreshToken])

  const refresh = useCallback(() => setRefreshToken((value) => value + 1), [])

  const clear = useCallback(() => {
    const now = Date.now()
    clearedAtRef.current = now
    setClearedAt(now)
    setItems([])
    setTotalCount(0)
  }, [])

  const restore = useCallback(() => {
    clearedAtRef.current = null
    setClearedAt(null)
    setRefreshToken((value) => value + 1)
  }, [])

  return {
    items,
    totalCount,
    errors,
    loading,
    refreshing,
    error,
    fetchedAt,
    cleared: clearedAt !== null,
    refresh,
    clear,
    restore
  }
}
