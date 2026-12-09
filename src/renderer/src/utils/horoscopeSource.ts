import type { HoroscopeResult } from '../../../shared/types'

export function horoscopeSource(provider: HoroscopeResult['provider'] | undefined): {
  label: string
  url: string | null
} {
  if (provider === 'europaplus') {
    return { label: 'Европа Плюс', url: 'https://europaplus.ru/horoscope' }
  }
  return { label: 'Локальный резерв', url: null }
}
