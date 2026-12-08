import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { NewsFeedError, NewsItem } from '../../../shared/types'
import { DEFAULT_NEWS_REFRESH_SEC } from '../../../shared/defaults'
import { formatIpcError } from '../utils/format'

export function useNews(feeds: string[], limit = 5, refreshSec = DEFAULT_NEWS_REFRESH_SEC) {
  const feedKey = feeds.join('\n')
  const feedList = useMemo(() => (feedKey ? feedKey.split('\n') : []), [feedKey])
  const [items, setItems] = useState<NewsItem[]>([])
  const [errors, setErrors] = useState<NewsFeedError[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fetchedAt, setFetchedAt] = useState<string | null>(null)
  const [refreshToken, setRefreshToken] = useState(0)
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
        const result = await window.widgetApi.news.fetch(feedList, limit)
        if (!alive) return
        setItems(result.items)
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
  }, [feedList, limit, refreshMs, refreshToken])

  const refresh = useCallback(() => setRefreshToken((value) => value + 1), [])

  return { items, errors, loading, refreshing, error, fetchedAt, refresh }
}
