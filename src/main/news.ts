import Parser from 'rss-parser'
import type {
  NewsDiscoverResult,
  NewsFeedError,
  NewsFetchResult,
  NewsItem,
  NewsPriority
} from '../shared/types'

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

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&#x27;/gi, "'")
}

function stripHtml(value: string): string {
  return decodeHtmlEntities(
    value
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
}

export function parseTelegramChannel(feedUrl: string): string | null {
  try {
    const url = new URL(feedUrl)
    const host = url.hostname.replace(/^www\./, '').toLowerCase()
    if (host !== 't.me' && host !== 'telegram.me') return null
    const parts = url.pathname.split('/').filter(Boolean)
    const slug = parts[0] === 's' ? parts[1] : parts.length === 1 ? parts[0] : null
    if (!slug || !/^[A-Za-z0-9_]{4,}$/.test(slug)) return null
    return slug
  } catch {
    return null
  }
}

export function parseTelegramHtml(html: string, channel: string): NewsItem[] {
  const titleMatch = html.match(/<div class="tgme_channel_info_header_title"[^>]*>([\s\S]*?)<\/div>/)
  const source = compact(titleMatch ? stripHtml(titleMatch[1]) : '', 80) || `@${channel}`
  const blocks = html.split('<div class="tgme_widget_message_wrap').slice(1)
  const now = Date.now()
  const items: NewsItem[] = []

  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index]
    const postMatch = block.match(/data-post="([^"]+)"/)
    const textMatch = block.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/)
    if (!postMatch || !textMatch) continue

    const title = compact(stripHtml(textMatch[1]), 240)
    if (!title) continue

    const link = `https://t.me/${postMatch[1]}`
    const timeMatch = block.match(/<time[^>]+datetime="([^"]+)"/)
    items.push({
      id: `${source}:${link}`,
      title,
      link,
      source,
      publishedAt: safeDate(timeMatch?.[1], now - index)
    })
  }

  return items
}

async function fetchFeed(feedUrl: string): Promise<NewsItem[]> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  const telegramChannel = parseTelegramChannel(feedUrl)
  const targetUrl = telegramChannel ? `https://t.me/s/${telegramChannel}` : feedUrl

  try {
    const response = await fetch(targetUrl, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        accept: telegramChannel
          ? 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5'
          : 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5',
        'user-agent': telegramChannel
          ? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
          : 'PulseOverlay/0.1 (+https://github.com/myoverlaywidget)'
      }
    })

    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const contentLength = Number(response.headers.get('content-length') ?? 0)
    if (contentLength > MAX_BODY_BYTES) throw new Error('Лента слишком большая')

    const body = await response.text()
    if (body.length > MAX_BODY_BYTES) throw new Error('Лента слишком большая')

    if (telegramChannel) {
      return parseTelegramHtml(body, telegramChannel)
    }

    const parsed = await parser.parseString(body)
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

const PRIORITY_WEIGHT: Record<NewsPriority, number> = {
  high: 2,
  normal: 1,
  low: 0
}

export async function fetchNews(
  feedUrls: string[],
  limit = 5,
  priorities: Record<string, NewsPriority> = {}
): Promise<NewsFetchResult> {
  const safeLimit = Math.min(100, Math.max(1, Math.round(Number.isFinite(limit) ? limit : 5)))
  const results = await Promise.allSettled(feedUrls.map((feed) => fetchFeed(feed)))
  const items: Array<NewsItem & { priority: number }> = []
  const errors: NewsFeedError[] = []

  results.forEach((result, index) => {
    const feedUrl = feedUrls[index]
    const weight = PRIORITY_WEIGHT[priorities[feedUrl] ?? 'normal'] ?? 1
    if (result.status === 'fulfilled') {
      for (const item of result.value) {
        items.push({ ...item, priority: weight })
      }
    } else {
      const message =
        result.reason instanceof Error ? result.reason.message : String(result.reason ?? 'Неизвестная ошибка')
      errors.push({ feed: feedUrl, message: message.slice(0, 200) })
    }
  })

  const seen = new Set<string>()
  const uniqueItems = items.filter((item) => {
    if (seen.has(item.link)) return false
    seen.add(item.link)
    return true
  })

  uniqueItems.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority
    return Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
  })

  const stripped: NewsItem[] = uniqueItems.slice(0, safeLimit).map(({ priority: _p, ...item }) => item)

  return {
    items: stripped,
    totalCount: uniqueItems.length,
    errors,
    fetchedAt: new Date().toISOString()
  }
}

async function fetchTextWithTimeout(url: string, accept: string): Promise<{ ok: boolean; body: string; finalUrl: string }> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 10_000)
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        accept,
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
      }
    })
    if (!response.ok) return { ok: false, body: '', finalUrl: response.url || url }
    const contentLength = Number(response.headers.get('content-length') ?? 0)
    if (contentLength > MAX_BODY_BYTES) return { ok: false, body: '', finalUrl: response.url || url }
    const body = await response.text()
    if (body.length > MAX_BODY_BYTES) return { ok: false, body: '', finalUrl: response.url || url }
    return { ok: true, body, finalUrl: response.url || url }
  } catch {
    return { ok: false, body: '', finalUrl: url }
  } finally {
    clearTimeout(timeout)
  }
}

function looksLikeFeedXml(body: string): boolean {
  const head = body.slice(0, 2000).toLowerCase()
  return head.includes('<rss') || head.includes('<feed') || head.includes('<rdf:rdf')
}

function extractAlternateFeedUrls(html: string, baseUrl: string): string[] {
  const urls: string[] = []
  const linkRe = /<link\b[^>]*>/gi
  let match: RegExpExecArray | null
  while ((match = linkRe.exec(html)) !== null) {
    const tag = match[0]
    if (!/rel=["'][^"']*alternate[^"']*["']/i.test(tag)) continue
    if (!/type=["']application\/(rss|atom)\+xml["']/i.test(tag)) continue
    const hrefMatch = tag.match(/href=["']([^"']+)["']/i)
    if (!hrefMatch) continue
    try {
      const resolved = new URL(decodeHtmlEntities(hrefMatch[1]), baseUrl).toString()
      if ((resolved.startsWith('https://') || resolved.startsWith('http://')) && !urls.includes(resolved)) {
        urls.push(resolved)
      }
    } catch {
      // Ignore malformed href.
    }
  }
  return urls
}

export async function discoverNewsFeed(rawInput: string): Promise<NewsDiscoverResult> {
  const trimmed = rawInput.trim()
  if (!trimmed) throw new Error('Введите адрес сайта, RSS или @канал')

  if (trimmed.startsWith('@') && /^@[A-Za-z0-9_]{4,}$/.test(trimmed)) {
    const slug = trimmed.slice(1)
    return { url: `https://t.me/${slug}`, title: `@${slug}` }
  }

  const normalizedUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  let parsedUrl: URL
  try {
    parsedUrl = new URL(normalizedUrl)
  } catch {
    throw new Error('Некорректный адрес сайта или канала')
  }
  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    throw new Error('Поддерживаются только http:// и https://')
  }

  const tgSlug = parseTelegramChannel(parsedUrl.toString())
  if (tgSlug) {
    return { url: `https://t.me/${tgSlug}`, title: `@${tgSlug}` }
  }

  const page = await fetchTextWithTimeout(
    parsedUrl.toString(),
    'application/rss+xml, application/atom+xml, text/html, application/xhtml+xml;q=0.9, */*;q=0.5'
  )

  if (page.ok && looksLikeFeedXml(page.body)) {
    try {
      const feed = await parser.parseString(page.body)
      return {
        url: page.finalUrl,
        title: compact(feed.title, 80) || parsedUrl.hostname.replace(/^www\./, '')
      }
    } catch {
      // Not valid XML, fall through.
    }
  }

  const candidates = page.ok ? extractAlternateFeedUrls(page.body, page.finalUrl) : []
  const origin = parsedUrl.origin
  const commonPaths = ['/rss', '/rss.xml', '/feed', '/atom.xml', '/news/rss', '/rss/news.xml']
  for (const path of commonPaths) {
    const candidate = `${origin}${path}`
    if (!candidates.includes(candidate)) candidates.push(candidate)
  }

  for (const candidate of candidates.slice(0, 8)) {
    const res = await fetchTextWithTimeout(
      candidate,
      'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5'
    )
    if (!res.ok || !looksLikeFeedXml(res.body)) continue
    try {
      const feed = await parser.parseString(res.body)
      if (feed.items.length > 0 || feed.title) {
        return {
          url: res.finalUrl,
          title: compact(feed.title, 80) || parsedUrl.hostname.replace(/^www\./, '')
        }
      }
    } catch {
      // Try next candidate.
    }
  }

  throw new Error('На этом сайте не найдена RSS/Atom-лента')
}
