import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { NewsFeedError, NewsItem } from '../../../shared/types'
import { NEWS_REFRESH_MS } from '../../../shared/defaults'

function describeError(error: unknown): string {
  if (!(error instanceof Error)) return 'Не удалось загрузить новости'
  return error.message.replace(/^Error invoking remote method '[^']+':\s*/i, '')
}

export function useNews(feeds: string[]) {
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

  useEffect(() => {
    let alive = true
    let timer: number | undefined

    const load = async (): Promise<void> => {
      if (loadedOnce.current) setRefreshing(true)
      else setLoading(true)
      setError(null)

      try {
        const result = await window.widgetApi.news.fetch(feedList)
        if (!alive) return
        setItems(result.items)
        setErrors(result.errors)
        setFetchedAt(result.fetchedAt)
      } catch (loadError) {
        if (!alive) return
        setError(describeError(loadError))
        setErrors([])
      } finally {
        if (alive) {
          loadedOnce.current = true
          setLoading(false)
          setRefreshing(false)
        }
      }
    }

    void load()
    timer = window.setInterval(() => void load(), NEWS_REFRESH_MS)
    return () => {
      alive = false
      if (timer !== undefined) window.clearInterval(timer)
    }
  }, [feedList, refreshToken])

  const refresh = useCallback(() => setRefreshToken((value) => value + 1), [])

  return { items, errors, loading, refreshing, error, fetchedAt, refresh }
}
