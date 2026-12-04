import type { WidgetApi } from '../../shared/types'

declare global {
  interface Window {
    widgetApi: WidgetApi
  }
}

export {}
