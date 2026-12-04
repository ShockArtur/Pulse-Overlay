import type { WeatherHour } from '../../../shared/types'

const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86])
const RAIN_CODES = new Set([61, 63, 65, 66, 67, 80, 81, 82])
const DRIZZLE_CODES = new Set([51, 53, 55, 56, 57])
const STORM_CODES = new Set([95, 96, 99])
const HEAVY_CODES = new Set([65, 67, 75, 82, 86, 95, 96, 99])
const MODERATE_CODES = new Set([63, 73, 81])

export function weatherLabel(code: number): string {
  if (code === 0) return 'Ясно'
  if (code === 1) return 'Преимущественно ясно'
  if (code === 2) return 'Переменная облачность'
  if (code === 3) return 'Пасмурно'
  if (code === 45 || code === 48) return 'Туман'
  if (DRIZZLE_CODES.has(code)) return 'Морось'
  if (SNOW_CODES.has(code)) return 'Снег'
  if (code === 66 || code === 67) return 'Ледяной дождь'
  if (STORM_CODES.has(code)) return 'Гроза'
  if (RAIN_CODES.has(code)) return 'Дождь'
  return 'Облачно'
}

export function formatTemperature(value: number): string {
  const rounded = Math.round(value)
  return `${rounded < 0 ? '−' : ''}${Math.abs(rounded)}°`
}

export function formatHour(time: string): string {
  const match = time.match(/T(\d{2}:\d{2})/)
  return match?.[1] ?? time
}

function isPrecipitation(hour: WeatherHour): boolean {
  return hour.precipitationProbability >= 35 || (hour.weatherCode >= 51 && hour.weatherCode <= 99)
}

function precipitationKind(code: number): string {
  if (SNOW_CODES.has(code)) return 'снег'
  if (STORM_CODES.has(code)) return 'гроза'
  if (DRIZZLE_CODES.has(code)) return 'морось'
  if (RAIN_CODES.has(code)) return 'дождь'
  return 'осадки'
}

function precipitationIntensity(code: number, probability: number): string {
  if (HEAVY_CODES.has(code)) return 'Сильный'
  if (MODERATE_CODES.has(code)) return 'Умеренный'
  // Cloud/precipitation-free codes only get a probability-based wording.
  if (!SNOW_CODES.has(code) && !RAIN_CODES.has(code) && !DRIZZLE_CODES.has(code) && !STORM_CODES.has(code)) {
    if (probability >= 70) return 'Сильный'
    if (probability >= 45) return 'Умеренный'
  }
  return 'Слабый'
}

function nextHour(time: string): string {
  const date = new Date(time)
  if (Number.isNaN(date.getTime())) return ''
  date.setHours(date.getHours() + 1)
  return `${String(date.getHours()).padStart(2, '0')}:00`
}

export function nextPrecipitation(hourly: WeatherHour[], currentTime: string): string {
  if (hourly.length === 0) return 'Нет данных об осадках'

  const currentHour = `${currentTime.slice(0, 13)}:00`
  let index = hourly.findIndex((hour) => hour.time >= currentHour)
  if (index < 0) return 'Осадков не ожидается'

  while (index < hourly.length && !isPrecipitation(hourly[index])) index += 1
  if (index >= hourly.length) return 'Осадков не ожидается'

  const first = index
  let maxProbability = 0
  while (index < hourly.length && isPrecipitation(hourly[index])) {
    maxProbability = Math.max(maxProbability, hourly[index].precipitationProbability)
    index += 1
  }

  const start = hourly[first]
  const end = nextHour(hourly[index - 1].time)
  const kind = precipitationKind(start.weatherCode)
  const intensity = precipitationIntensity(start.weatherCode, maxProbability)
  return end
    ? `${intensity} ${kind} с ${formatHour(start.time)} до ${end}`
    : `${intensity} ${kind} с ${formatHour(start.time)}`
}
