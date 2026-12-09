export const ZODIAC_SIGNS = [
  'aries',
  'taurus',
  'gemini',
  'cancer',
  'leo',
  'virgo',
  'libra',
  'scorpio',
  'sagittarius',
  'capricorn',
  'aquarius',
  'pisces'
] as const

export type ZodiacSign = (typeof ZODIAC_SIGNS)[number]

export const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const

export type Corner = (typeof CORNERS)[number]

export const MESSENGER_SOURCES = ['demo', 'web', 'system', 'matrix'] as const

export type MessengerSource = (typeof MESSENGER_SOURCES)[number]

export const MESSENGER_VIEWS = ['tabs', 'feed'] as const

export type MessengerView = (typeof MESSENGER_VIEWS)[number]

export const WEB_SERVICES = ['max', 'telegram', 'vk', 'whatsapp'] as const

export type WebServiceId = (typeof WEB_SERVICES)[number]

export const WIDGET_SECTIONS = ['messengers', 'news', 'weather', 'horoscope'] as const

export type WidgetSection = (typeof WIDGET_SECTIONS)[number]

export const ACCENT_THEMES = ['cyan', 'violet', 'emerald', 'amber', 'rose'] as const

export type AccentTheme = (typeof ACCENT_THEMES)[number]

export const NEWS_PRIORITIES = ['high', 'normal', 'low'] as const

export type NewsPriority = (typeof NEWS_PRIORITIES)[number]

export interface WeatherLocation {
  name: string
  latitude: number
  longitude: number
  country?: string
  admin1?: string
  timezone?: string
}

export interface WeatherCity extends WeatherLocation {
  id: number
}

export interface WeatherCurrent {
  time: string
  temperature: number
  apparentTemperature: number
  weatherCode: number
  windSpeed: number
  humidity: number
  isDay: boolean
}

export interface WeatherHour {
  time: string
  temperature: number
  precipitationProbability: number
  weatherCode: number
}

export interface WeatherDay {
  date: string
  weatherCode: number
  max: number
  min: number
  sunrise: string
  sunset: string
}

export interface WeatherData {
  location: WeatherLocation
  current: WeatherCurrent
  hourly: WeatherHour[]
  daily: WeatherDay[]
  fetchedAt: string
  timezone: string
}

export interface WebMessage {
  id: string
  title: string
  body: string
  receivedAt: string
}

export interface WebSessionState {
  id: WebServiceId
  name: string
  url: string
  /** A login/monitor window exists (it may be hidden after login). */
  opened: boolean
  unread: number
  messages: WebMessage[]
  lastNotificationAt: string | null
}

export interface Settings {
  /** HTTP(S) RSS/Atom feeds or public Telegram channels, one URL per entry. */
  rssFeeds: string[]
  /** Optional per-feed priority ('high' | 'normal' | 'low'). */
  newsFeedPriorities?: Record<string, NewsPriority>
  /** Number of news items displayed in the widget (1..15). */
  newsLimit: number
  /** News auto-refresh interval in seconds (5..600). */
  newsRefreshSec: number
  zodiacSign: ZodiacSign
  /** Whole-window opacity, 0.55..1. */
  opacity: number
  /** Accent color theme for the widget shell and controls. */
  accentTheme: AccentTheme
  alwaysOnTop: boolean
  /** Corner used on first launch and by “reset position”. */
  corner: Corner
  /** Last dragged window coordinates, restored on launch if visible. */
  windowPosition?: { x: number; y: number } | null
  /** Where the messenger block gets its data from. */
  messengerSource: MessengerSource
  /** Display layout for messengers: per-service tabs or unified feed. */
  messengerView: MessengerView
  /** Messenger tabs hidden from the widget. */
  hiddenMessengers: WebServiceId[]
  /** Web sessions that should be restored after restart. */
  enabledWebSessions: WebServiceId[]
  /** Whole widget sections hidden from the dashboard. */
  hiddenSections: WidgetSection[]
  /** Display order of all dashboard sections. */
  sectionOrder: WidgetSection[]
  /** City used by the weather block. */
  weatherLocation: WeatherLocation
  /** Version of the welcome/changelog modal already dismissed by the user. */
  seenAppVersion?: string | null
}

export interface NewsItem {
  id: string
  title: string
  link: string
  source: string
  publishedAt: string
}

export interface NewsFeedError {
  feed: string
  message: string
}

export interface NewsFetchResult {
  items: NewsItem[]
  totalCount: number
  errors: NewsFeedError[]
  fetchedAt: string
}

export interface HoroscopeResult {
  sign: ZodiacSign
  date: string
  text: string
  source: 'remote' | 'fallback'
  provider: 'europaplus' | 'fallback'
  fetchedAt: string
}

export interface IntegrationStatus {
  available: boolean
  configured: boolean
  reason: string
}

export interface NotificationCapabilities {
  platform: string
  system: IntegrationStatus
  matrix: IntegrationStatus
  telegram: IntegrationStatus
}

export interface AppInfo {
  version: string
  platform: string
  hotkey: string
  userDataPath: string
}

export interface UpdateInfo {
  available: boolean
  currentVersion: string
  latestVersion: string
  releaseUrl: string
  downloadUrl: string | null
}

/**
 * Typed bridge exposed by the preload script as `window.widgetApi`.
 * The renderer never gets direct access to Node or Electron.
 */
export interface WidgetApi {
  settings: {
    get: () => Promise<Settings>
    save: (patch: Partial<Settings>) => Promise<Settings>
    reset: () => Promise<Settings>
  }
  news: {
    fetch: (
      feeds: string[],
      limit?: number,
      priorities?: Record<string, NewsPriority>
    ) => Promise<NewsFetchResult>
  }
  horoscope: {
    fetch: (sign: ZodiacSign) => Promise<HoroscopeResult>
  }
  weather: {
    get: (location: WeatherLocation) => Promise<WeatherData>
    searchCities: (query: string) => Promise<WeatherCity[]>
  }
  window: {
    hide: () => Promise<void>
    resetPosition: (corner: Corner) => Promise<void>
    /** Resize the widget to the measured content height (clamped in main). */
    setContentHeight: (height: number) => Promise<void>
    /** While hovering, the widget becomes fully opaque; false restores settings.opacity. */
    setHoverOpacity: (hovered: boolean) => Promise<void>
    /** Temporarily preview window opacity while dragging the slider; null restores normal mode. */
    previewOpacity: (opacity: number | null) => Promise<void>
  }
  integrations: {
    getNotificationCapabilities: () => Promise<NotificationCapabilities>
  }
  webSessions: {
    list: () => Promise<WebSessionState[]>
    open: (service: WebServiceId) => Promise<void>
    clear: (service: WebServiceId) => Promise<void>
    logout: (service: WebServiceId) => Promise<void>
    onUpdate: (callback: (sessions: WebSessionState[]) => void) => () => void
  }
  app: {
    getInfo: () => Promise<AppInfo>
    getAutoLaunch: () => Promise<boolean>
    setAutoLaunch: (enabled: boolean) => Promise<boolean>
    checkUpdates: () => Promise<UpdateInfo>
    installUpdate: (downloadUrl: string) => Promise<void>
    openExternal: (url: string) => Promise<void>
    quit: () => Promise<void>
  }
  events: {
    /** Fired when “Настройки” is chosen from the tray menu. Returns an unsubscribe function. */
    onOpenSettings: (callback: () => void) => () => void
  }
}
