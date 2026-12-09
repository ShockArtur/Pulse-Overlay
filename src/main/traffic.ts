import type { TrafficCity, TrafficData, TrafficLocation } from '../shared/types'

const SUGGEST_URL = 'https://suggest-maps.yandex.ru/suggest-geo'
const REGINFO_URL = 'https://export.yandex.ru/bar/reginfo.xml'
const REQUEST_TIMEOUT_MS = 10_000

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

function decodeXml(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'")
    .trim()
}

function extractTag(xml: string, tag: string): string | null {
  const match = xml.match(new RegExp(`<${tag}(?:>|\\s[^>]*>)([\\s\\S]*?)<\\/${tag}>`, 'i'))
  return match ? decodeXml(match[1].replace(/<[^>]+>/g, '')) : null
}

function extractRuHint(xml: string): string | null {
  const ruMatch = xml.match(/<hint[^>]+lang=["']ru["'][^>]*>([\s\S]*?)<\/hint>/i)
  if (ruMatch) return decodeXml(ruMatch[1])
  const anyMatch = xml.match(/<hint[^>]*>([\s\S]*?)<\/hint>/i)
  return anyMatch ? decodeXml(anyMatch[1]) : null
}

export function parseTrafficLocation(value: unknown): TrafficLocation | null {
  const data = record(value)
  if (!data) return null
  const name = asString(data.name)
  const regionId = asNumber(data.regionId)
  if (!name || regionId === null || regionId <= 0) return null

  const subtitle = asString(data.subtitle)
  const latitude = asNumber(data.latitude)
  const longitude = asNumber(data.longitude)

  return {
    name: name.slice(0, 120),
    regionId: Math.round(regionId),
    ...(subtitle ? { subtitle: subtitle.slice(0, 160) } : {}),
    ...(latitude !== null && latitude >= -90 && latitude <= 90 ? { latitude } : {}),
    ...(longitude !== null && longitude >= -180 && longitude <= 180 ? { longitude } : {})
  }
}

export function normalizeTrafficLocation(
  value: unknown,
  fallback: TrafficLocation
): TrafficLocation {
  return parseTrafficLocation(value) ?? { ...fallback }
}

async function fetchText(url: URL, accept: string): Promise<string> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        accept,
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    })
    if (!response.ok) throw new Error(`Сервис пробок ответил ${response.status}`)
    return await response.text()
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Сервис пробок не ответил за 10 секунд')
    }
    throw error
  } finally {
    clearTimeout(timer)
  }
}

export async function searchTrafficCities(rawQuery: string): Promise<TrafficCity[]> {
  const query = rawQuery.trim()
  if (query.length < 2 || query.length > 80) return []

  const url = new URL(SUGGEST_URL)
  url.searchParams.set('part', query)
  url.searchParams.set('lang', 'ru_RU')
  url.searchParams.set('v', '9')
  url.searchParams.set('n', '8')
  url.searchParams.set('search_type', 'tune')

  const raw = await fetchText(url, 'application/json')
  let parsed: Record<string, unknown> | null = null
  try {
    parsed = record(JSON.parse(raw))
  } catch {
    throw new Error('Некорректный ответ поиска населённых пунктов')
  }

  const results = Array.isArray(parsed?.results) ? parsed.results : []
  const cities: TrafficCity[] = []
  const seen = new Set<number>()

  for (const itemRaw of results) {
    const item = record(itemRaw)
    if (!item) continue
    const id = asNumber(item.geoid)
    const name = asString(item.title)
    if (id === null || id <= 0 || !name || seen.has(id)) continue
    seen.add(id)

    let latitude: number | undefined
    let longitude: number | undefined
    const pos = asString(item.pos)
    if (pos) {
      const [lonStr, latStr] = pos.split(',')
      const lon = Number(lonStr)
      const lat = Number(latStr)
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        latitude = lat
        longitude = lon
      }
    }

    const subtitle = asString(item.subtitle)
    cities.push({
      id: Math.round(id),
      name,
      ...(subtitle ? { subtitle } : {}),
      ...(latitude !== undefined ? { latitude } : {}),
      ...(longitude !== undefined ? { longitude } : {})
    })
  }

  return cities
}

export async function fetchTraffic(location: TrafficLocation): Promise<TrafficData> {
  const url = new URL(REGINFO_URL)
  url.searchParams.set('region', String(location.regionId))

  const xml = await fetchText(url, 'application/xml, text/xml, */*')
  const trafficMatch = xml.match(/<traffic\b[^>]*>([\s\S]*?)<\/traffic>/i)
  const trafficBody = trafficMatch?.[1] ?? ''

  const fallbackMapUrl =
    typeof location.latitude === 'number' && typeof location.longitude === 'number'
      ? `https://yandex.ru/maps/?ll=${location.longitude},${location.latitude}&z=12&l=trf`
      : `https://yandex.ru/maps/${location.regionId}/?l=trf`

  const levelStr = extractTag(trafficBody, 'level')
  const levelNum = levelStr !== null ? Number(levelStr) : NaN
  const available = Number.isFinite(levelNum) && levelNum >= 0 && levelNum <= 10

  if (!available) {
    return {
      location,
      available: false,
      level: null,
      icon: 'unknown',
      hint: 'Индекс пробок недоступен для этого населённого пункта',
      trend: 0,
      time: null,
      mapUrl: fallbackMapUrl,
      fetchedAt: new Date().toISOString()
    }
  }

  const rawIcon = (extractTag(trafficBody, 'icon') ?? '').toLowerCase()
  const icon: TrafficData['icon'] =
    rawIcon === 'green' || rawIcon === 'yellow' || rawIcon === 'red'
      ? rawIcon
      : levelNum <= 3
        ? 'green'
        : levelNum <= 6
          ? 'yellow'
          : 'red'

  const hint =
    extractRuHint(trafficBody) ??
    (levelNum <= 3
      ? 'Дороги свободны'
      : levelNum <= 6
        ? 'Движение плотное'
        : 'Серьёзные пробки')

  const trendStr = extractTag(trafficBody, 'tend')
  const trendRaw = trendStr !== null ? Number(trendStr) : 0
  const trend = Number.isFinite(trendRaw) ? Math.sign(trendRaw) : 0
  const time = extractTag(trafficBody, 'time')
  const rawUrl = extractTag(trafficBody, 'url')
  const mapUrl = rawUrl && rawUrl.startsWith('https://') ? rawUrl : fallbackMapUrl

  return {
    location,
    available: true,
    level: Math.round(levelNum),
    icon,
    hint,
    trend,
    time,
    mapUrl,
    fetchedAt: new Date().toISOString()
  }
}
