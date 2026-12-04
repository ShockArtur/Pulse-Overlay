import type { HoroscopeResult } from '../../../shared/types'

export function horoscopeSource(provider: HoroscopeResult['provider'] | undefined): {
  label: string
  url: string | null
} {
  if (provider === 'europaplus') {
    return { label: 'Европа Плюс', url: 'https://europaplus.ru/horoscope' }
  }
  if (provider === 'freehoroscopeapi') {
    return { label: 'FreeHoroscopeAPI', url: 'https://freehoroscopeapi.com' }
  }
  if (provider === 'horoscope-app') {
    return { label: 'Horoscope API', url: null }
  }
  return { label: 'Локальный резерв', url: null }
}
