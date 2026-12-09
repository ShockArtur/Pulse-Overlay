import type { WeatherData, WeatherHour } from '../../../shared/types'

export type WeatherAlertKind = 'storm' | 'blizzard' | 'snow' | 'ice' | 'wind' | 'rain' | 'fog' | 'temp'

export interface WeatherAlert {
  id: string
  kind: WeatherAlertKind
  severity: 'warn' | 'danger'
  label: string
}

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

export function extractWeatherAlerts(data: WeatherData): WeatherAlert[] {
  const alerts: WeatherAlert[] = []
  const currentHour = `${data.current.time.slice(0, 13)}:00`
  const startIdx = Math.max(
    0,
    data.hourly.findIndex((hour) => hour.time >= currentHour)
  )
  const soonHours = data.hourly.slice(startIdx, startIdx + 3)
  const nextHourWindow = data.hourly.slice(startIdx, startIdx + 2)

  const currentWind = data.current.windSpeed
  const maxWind = Math.max(
    currentWind,
    ...soonHours.map((hour) => hour.windSpeed ?? 0)
  )

  const stormNow = STORM_CODES.has(data.current.weatherCode)
  const stormSoon = soonHours.find((hour) => STORM_CODES.has(hour.weatherCode))
  if (stormNow || stormSoon) {
    alerts.push({
      id: 'storm',
      kind: 'storm',
      severity: 'danger',
      label: stormNow
        ? 'Гроза сейчас'
        : `Гроза ожидается в ${formatHour(stormSoon!.time)}`
    })
  }

  const iceNow = data.current.weatherCode === 66 || data.current.weatherCode === 67
  const iceSoon = soonHours.find((hour) => hour.weatherCode === 66 || hour.weatherCode === 67)
  if (iceNow || iceSoon) {
    alerts.push({
      id: 'ice',
      kind: 'ice',
      severity: 'danger',
      label: iceNow
        ? 'Ледяной дождь · возможен гололёд'
        : `Ледяной дождь с ${formatHour(iceSoon!.time)}`
    })
  }

  const snowNow = SNOW_CODES.has(data.current.weatherCode)
  const snowSoon = soonHours.find((hour) => SNOW_CODES.has(hour.weatherCode))
  const hasSnow = snowNow || Boolean(snowSoon)
  const heavySnow =
    data.current.weatherCode === 75 ||
    data.current.weatherCode === 86 ||
    soonHours.some((hour) => hour.weatherCode === 75 || hour.weatherCode === 86)

  if (hasSnow && (maxWind >= 12 || (heavySnow && maxWind >= 10))) {
    alerts.push({
      id: 'blizzard',
      kind: 'blizzard',
      severity: 'danger',
      label: `Буран / метель · ветер до ${Math.round(maxWind)} м/с`
    })
  } else if (hasSnow) {
    alerts.push({
      id: 'snow',
      kind: 'snow',
      severity: heavySnow ? 'danger' : 'warn',
      label: snowNow
        ? heavySnow
          ? 'Сильный снегопад сейчас'
          : 'Снегопад сейчас'
        : `${heavySnow ? 'Сильный снегопад' : 'Снегопад'} с ${formatHour(snowSoon!.time)}`
    })
  }

  if (maxWind >= 12) {
    alerts.push({
      id: 'wind',
      kind: 'wind',
      severity: maxWind >= 17 ? 'danger' : 'warn',
      label:
        maxWind >= 17
          ? `Штормовой ветер до ${Math.round(maxWind)} м/с`
          : `Сильный ветер до ${Math.round(maxWind)} м/с`
    })
  }

  const rainNow =
    RAIN_CODES.has(data.current.weatherCode) || DRIZZLE_CODES.has(data.current.weatherCode)
  const rainNextHour = nextHourWindow.find(
    (hour) =>
      RAIN_CODES.has(hour.weatherCode) ||
      DRIZZLE_CODES.has(hour.weatherCode) ||
      (!SNOW_CODES.has(hour.weatherCode) &&
        !STORM_CODES.has(hour.weatherCode) &&
        hour.precipitationProbability >= 45)
  )
  const heavyRain =
    data.current.weatherCode === 65 ||
    data.current.weatherCode === 82 ||
    nextHourWindow.some((hour) => hour.weatherCode === 65 || hour.weatherCode === 82)

  if (!stormNow && !iceNow && (rainNow || rainNextHour)) {
    alerts.push({
      id: 'rain',
      kind: 'rain',
      severity: heavyRain ? 'danger' : 'warn',
      label: rainNow
        ? heavyRain
          ? 'Сильный ливень сейчас'
          : 'Сейчас идёт дождь'
        : `${heavyRain ? 'Ливень' : 'Дождь'} в ближайший час (${formatHour(rainNextHour!.time)})`
    })
  }

  if (data.current.weatherCode === 45 || data.current.weatherCode === 48) {
    alerts.push({
      id: 'fog',
      kind: 'fog',
      severity: 'warn',
      label: 'Туман · снижена видимость'
    })
  }

  if (data.current.temperature <= -25) {
    alerts.push({
      id: 'cold',
      kind: 'temp',
      severity: 'danger',
      label: `Сильный мороз (${formatTemperature(data.current.temperature)})`
    })
  } else if (data.current.temperature >= 33) {
    alerts.push({
      id: 'heat',
      kind: 'temp',
      severity: 'warn',
      label: `Сильная жара (${formatTemperature(data.current.temperature)})`
    })
  }

  return alerts
}
