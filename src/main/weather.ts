import type {
  WeatherCity,
  WeatherData,
  WeatherDay,
  WeatherHour,
  WeatherLocation
} from '../shared/types'

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast'
const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search'
const REQUEST_TIMEOUT_MS = 12_000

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

async function requestJson(url: URL): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { accept: 'application/json' }
    })
    if (!response.ok) throw new Error(`Open-Meteo ответил ${response.status}`)
    return await response.json()
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Open-Meteo не ответил за 12 секунд')
    }
    throw error
  } finally {
    clearTimeout(timer)
  }
}

export function parseWeatherLocation(value: unknown): WeatherLocation | null {
  const data = record(value)
  if (!data) return null
  const name = asString(data.name)
  const latitude = asNumber(data.latitude)
  const longitude = asNumber(data.longitude)
  if (!name || latitude === null || longitude === null) return null
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null

  return {
    name: name.slice(0, 120),
    latitude,
    longitude,
    ...(asString(data.country) ? { country: asString(data.country)!.slice(0, 120) } : {}),
    ...(asString(data.admin1) ? { admin1: asString(data.admin1)!.slice(0, 120) } : {}),
    ...(asString(data.timezone) ? { timezone: asString(data.timezone)!.slice(0, 80) } : {})
  }
}

export function normalizeWeatherLocation(
  value: unknown,
  fallback: WeatherLocation
): WeatherLocation {
  return parseWeatherLocation(value) ?? { ...fallback }
}

export async function searchWeatherCities(rawQuery: string): Promise<WeatherCity[]> {
  const query = rawQuery.trim()
  if (query.length < 2 || query.length > 80) return []

  const url = new URL(GEOCODING_URL)
  url.searchParams.set('name', query)
  url.searchParams.set('count', '6')
  url.searchParams.set('language', 'ru')
  url.searchParams.set('format', 'json')

  const payload = record(await requestJson(url))
  const results = Array.isArray(payload?.results) ? payload.results : []
  const cities: WeatherCity[] = []

  for (const raw of results) {
    const item = record(raw)
    if (!item) continue
    const id = asNumber(item.id)
    const name = asString(item.name)
    const latitude = asNumber(item.latitude)
    const longitude = asNumber(item.longitude)
    if (id === null || !name || latitude === null || longitude === null) continue
    cities.push({
      id,
      name,
      latitude,
      longitude,
      ...(asString(item.country) ? { country: asString(item.country)! } : {}),
      ...(asString(item.admin1) ? { admin1: asString(item.admin1)! } : {}),
      ...(asString(item.timezone) ? { timezone: asString(item.timezone)! } : {})
    })
  }

  return cities
}

export async function fetchWeather(location: WeatherLocation): Promise<WeatherData> {
  const url = new URL(FORECAST_URL)
  url.searchParams.set('latitude', String(location.latitude))
  url.searchParams.set('longitude', String(location.longitude))
  url.searchParams.set(
    'current',
    'temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m,is_day'
  )
  url.searchParams.set('hourly', 'temperature_2m,precipitation_probability,weather_code,wind_speed_10m')
  url.searchParams.set(
    'daily',
    'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset'
  )
  url.searchParams.set('timezone', 'auto')
  url.searchParams.set('forecast_days', '2')
  url.searchParams.set('wind_speed_unit', 'ms')

  const payload = record(await requestJson(url))
  const current = record(payload?.current)
  const temperature = asNumber(current?.temperature_2m)
  const apparent = asNumber(current?.apparent_temperature)
  const currentTime = asString(current?.time)
  if (!current || temperature === null || apparent === null || !currentTime) {
    throw new Error('Open-Meteo вернул неполный прогноз')
  }

  const hourlyRaw = record(payload?.hourly)
  const hourTimes = Array.isArray(hourlyRaw?.time) ? hourlyRaw.time : []
  const hourTemps = Array.isArray(hourlyRaw?.temperature_2m) ? hourlyRaw.temperature_2m : []
  const hourProbabilities = Array.isArray(hourlyRaw?.precipitation_probability)
    ? hourlyRaw.precipitation_probability
    : []
  const hourCodes = Array.isArray(hourlyRaw?.weather_code) ? hourlyRaw.weather_code : []
  const hourWinds = Array.isArray(hourlyRaw?.wind_speed_10m) ? hourlyRaw.wind_speed_10m : []

  const hourly: WeatherHour[] = []
  for (let index = 0; index < hourTimes.length; index += 1) {
    const time = asString(hourTimes[index])
    const value = asNumber(hourTemps[index])
    const probability = asNumber(hourProbabilities[index])
    const code = asNumber(hourCodes[index])
    const wind = asNumber(hourWinds[index])
    if (!time || value === null || code === null) continue
    hourly.push({
      time,
      temperature: value,
      precipitationProbability: probability ?? 0,
      weatherCode: code,
      ...(wind !== null ? { windSpeed: wind } : {})
    })
  }

  const dailyRaw = record(payload?.daily)
  const dayDates = Array.isArray(dailyRaw?.time) ? dailyRaw.time : []
  const dayCodes = Array.isArray(dailyRaw?.weather_code) ? dailyRaw.weather_code : []
  const dayMax = Array.isArray(dailyRaw?.temperature_2m_max)
    ? dailyRaw.temperature_2m_max
    : []
  const dayMin = Array.isArray(dailyRaw?.temperature_2m_min)
    ? dailyRaw.temperature_2m_min
    : []
  const daySunrise = Array.isArray(dailyRaw?.sunrise) ? dailyRaw.sunrise : []
  const daySunset = Array.isArray(dailyRaw?.sunset) ? dailyRaw.sunset : []

  const daily: WeatherDay[] = []
  for (let index = 0; index < dayDates.length; index += 1) {
    const date = asString(dayDates[index])
    const code = asNumber(dayCodes[index])
    const max = asNumber(dayMax[index])
    const min = asNumber(dayMin[index])
    if (!date || code === null || max === null || min === null) continue
    daily.push({
      date,
      weatherCode: code,
      max,
      min,
      sunrise: asString(daySunrise[index]) ?? '',
      sunset: asString(daySunset[index]) ?? ''
    })
  }

  const timezone = asString(payload?.timezone) ?? location.timezone ?? 'auto'
  return {
    location: { ...location, timezone },
    current: {
      time: currentTime,
      temperature,
      apparentTemperature: apparent,
      weatherCode: asNumber(current.weather_code) ?? 0,
      windSpeed: asNumber(current.wind_speed_10m) ?? 0,
      humidity: asNumber(current.relative_humidity_2m) ?? 0,
      isDay: asNumber(current.is_day) === 1
    },
    hourly,
    daily,
    fetchedAt: new Date().toISOString(),
    timezone
  }
}
