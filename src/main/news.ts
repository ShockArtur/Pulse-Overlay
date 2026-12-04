import Parser from 'rss-parser'
import type { NewsFeedError, NewsFetchResult, NewsItem } from '../shared/types'

const parser = new Parser()
const FETCH_TIMEOUT_MS = 15_000
const MAX_BODY_BYTES = 8 * 1024 * 1024

function compact(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return ''
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLength)
}

function safeDate(value: unknown, fallback: number): string {
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString()
  }
  return new Date(fallback).toISOString()
}

async function fetchFeed(feedUrl: string): Promise<NewsItem[]> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

  try {
    const response = await fetch(feedUrl, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5',
        'user-agent': 'PulseOverlay/0.1 (+https://github.com/myoverlaywidget)'
      }
    })

    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const contentLength = Number(response.headers.get('content-length') ?? 0)
    if (contentLength > MAX_BODY_BYTES) throw new Error('Лента слишком большая')

    const xml = await response.text()
    if (xml.length > MAX_BODY_BYTES) throw new Error('Лента слишком большая')

    const parsed = await parser.parseString(xml)
    const source = compact(parsed.title, 80) || new URL(feedUrl).hostname.replace(/^www\./, '')
    const now = Date.now()

    return parsed.items
      .map((item, index) => {
        const title = compact(item.title, 240)
        const link = typeof item.link === 'string' ? item.link.trim() : ''
        if (!title || !link) return null
        try {
          const url = new URL(link)
          if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
        } catch {
          return null
        }
        return {
          id: `${source}:${link}`,
          title,
          link,
          source,
          publishedAt: safeDate(item.isoDate ?? item.pubDate, now - index)
        } satisfies NewsItem
      })
      .filter((item): item is NewsItem => item !== null)
  } finally {
    clearTimeout(timeout)
  }
}

export async function fetchNews(feedUrls: string[]): Promise<NewsFetchResult> {
  const results = await Promise.allSettled(feedUrls.map((feed) => fetchFeed(feed)))
  const items: NewsItem[] = []
  const errors: NewsFeedError[] = []

  results.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      items.push(...result.value)
    } else {
      const message =
        result.reason instanceof Error ? result.reason.message : String(result.reason ?? 'Неизвестная ошибка')
      errors.push({ feed: feedUrls[index], message: message.slice(0, 200) })
    }
  })

  const seen = new Set<string>()
  const uniqueItems = items.filter((item) => {
    if (seen.has(item.link)) return false
    seen.add(item.link)
    return true
  })

  uniqueItems.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))

  return {
    items: uniqueItems.slice(0, 5),
    errors,
    fetchedAt: new Date().toISOString()
  }
}
