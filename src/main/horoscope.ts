import type { HoroscopeResult, ZodiacSign } from '../shared/types'
import { ZODIAC_SIGNS } from '../shared/types'

const DEFAULT_TIMEOUT_MS = 7_000
const MAX_ATTEMPTS = 3

const EUROPA_PLUS_CODES: Record<ZodiacSign, string> = {
  aries: 'oven',
  taurus: 'telec',
  gemini: 'bliznecy',
  cancer: 'rak',
  leo: 'lev',
  virgo: 'deva',
  libra: 'vesy',
  scorpio: 'scorpio',
  sagittarius: 'strelec',
  capricorn: 'rozeyrog',
  aquarius: 'vodoley',
  pisces: 'ryby'
}

interface ExtractedHoroscope {
  text: string
  date?: string
}

interface HoroscopeProvider {
  id: HoroscopeResult['provider']
  timeoutMs?: number
  buildUrl: (sign: ZodiacSign) => URL
  extract: (payload: unknown) => ExtractedHoroscope
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

const PROVIDERS: HoroscopeProvider[] = [
  {
    id: 'europaplus',
    timeoutMs: 7_000,
    buildUrl: (sign) => {
      const url = new URL('https://europaplus.ru/api/horoscope')
      url.searchParams.set('sign', EUROPA_PLUS_CODES[sign])
      return url
    },
    extract: (payload) => {
      const data = record(record(payload)?.data)
      const type = record(data?.type)
      const today = typeof type?.today === 'string' ? type.today : ''
      const forecast = typeof data?.forecast === 'string' ? data.forecast : ''
      return { text: today || forecast }
    }
  },
]

function localDateKey(): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function cleanText(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 3000)
}

async function requestProvider(
  provider: HoroscopeProvider,
  sign: ZodiacSign
): Promise<HoroscopeResult> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), provider.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  try {
    const response = await fetch(provider.buildUrl(sign), {
      signal: controller.signal,
      redirect: 'follow',
      headers: { accept: 'application/json', 'user-agent': 'PulseOverlay/0.1' }
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)

    const extracted = provider.extract((await response.json()) as unknown)
    const text = cleanText(extracted.text)
    if (!text) throw new Error('API вернул пустой прогноз')

    const apiDate = extracted.date ?? ''
    return {
      sign,
      date: /^\d{4}-\d{2}-\d{2}$/.test(apiDate) ? apiDate : localDateKey(),
      text,
      source: 'remote',
      provider: provider.id,
      fetchedAt: new Date().toISOString()
    }
  } finally {
    clearTimeout(timeout)
  }
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

export async function fetchHoroscope(sign: ZodiacSign): Promise<HoroscopeResult> {
  if (!ZODIAC_SIGNS.includes(sign)) throw new Error('Неизвестный знак зодиака')

  let lastError: unknown = new Error('Нет доступных источников гороскопа')
  for (const provider of PROVIDERS) {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      try {
        return await requestProvider(provider, sign)
      } catch (error) {
        lastError = error
        if (attempt < MAX_ATTEMPTS) await delay(250 * attempt)
      }
    }
    console.warn(
      `[horoscope] ${provider.id} недоступен после ${MAX_ATTEMPTS} попыток:`,
      lastError
    )
  }
  throw lastError
}
