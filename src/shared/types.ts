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

export const SYSTEM_NOTIFICATION_FILTERS = ['messengers', 'all'] as const

export type SystemNotificationFilter = (typeof SYSTEM_NOTIFICATION_FILTERS)[number]

export type SystemNotificationAccess = 'allowed' | 'denied' | 'unspecified' | 'unsupported'

export const MESSENGER_VIEWS = ['tabs', 'feed'] as const

export type MessengerView = (typeof MESSENGER_VIEWS)[number]

export const WEB_SERVICES = ['max', 'telegram', 'vk', 'whatsapp'] as const

export type WebServiceId = (typeof WEB_SERVICES)[number]

export const WIDGET_SECTIONS = [
  'messengers',
  'media',
  'timer',
  'news',
  'weather',
  'traffic',
  'horoscope'
] as const

export type WidgetSection = (typeof WIDGET_SECTIONS)[number]

export const ACCENT_THEMES = ['cyan', 'violet', 'emerald', 'amber', 'rose'] as const

export type AccentTheme = (typeof ACCENT_THEMES)[number]

export const THEME_MODES = ['system', 'dark', 'light'] as const

export type ThemeMode = (typeof THEME_MODES)[number]

export type ResolvedTheme = 'dark' | 'light'

export const BACKDROP_MATERIALS = ['solid', 'mica', 'acrylic'] as const

export type BackdropMaterial = (typeof BACKDROP_MATERIALS)[number]

export const NEWS_PRIORITIES = ['high', 'normal', 'low'] as const

export type NewsPriority = (typeof NEWS_PRIORITIES)[number]

export interface NewsGroup {
  id: string
  name: string
  feeds: string[]
}

export type DndReason = 'manual' | 'timer' | 'schedule' | 'fullscreen'

export interface DndSettings {
  enabled: boolean
  /** ISO timestamp when a temporary timer (e.g. 1h or until morning) expires. */
  until: string | null
  scheduleEnabled: boolean
  /** HH:MM local time, e.g. '23:00' */
  scheduleStart: string
  /** HH:MM local time, e.g. '08:00' */
  scheduleEnd: string
  /** Automatically enable DND when a fullscreen app or game is active. */
  fullscreenAuto: boolean
}

export interface DndStatus {
  active: boolean
  reasons: DndReason[]
  until: string | null
}

export interface TrafficLocation {
  name: string
  regionId: number
  subtitle?: string
  latitude?: number
  longitude?: number
}

export interface TrafficCity {
  id: number
  name: string
  subtitle?: string
  latitude?: number
  longitude?: number
}

export interface TrafficData {
  location: TrafficLocation
  available: boolean
  level: number | null
  icon: 'green' | 'yellow' | 'red' | 'unknown'
  hint: string
  trend: number
  time: string | null
  mapUrl: string
  fetchedAt: string
}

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
  windSpeed?: number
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

export interface WindowBounds {
  x: number
  y: number
  width: number
  height: number
}

export interface DetachedWindowConfig {
  detached: boolean
  bounds?: WindowBounds | null
  /** True once the user manually resized this detached window's height. */
  manualHeight?: boolean
}

export interface Settings {
  /** HTTP(S) RSS/Atom feeds or public Telegram channels, one URL per entry. */
  rssFeeds: string[]
  /** Named folders/groups of news feeds. */
  newsGroups?: NewsGroup[]
  /** Currently selected news group id, or null for all feeds. */
  activeNewsGroupId?: string | null
  /** Optional per-feed priority ('high' | 'normal' | 'low'). */
  newsFeedPriorities?: Record<string, NewsPriority>
  /** Number of news items displayed in the widget (1..15). */
  newsLimit: number
  /** News auto-refresh interval in seconds (5..600). */
  newsRefreshSec: number
  zodiacSign: ZodiacSign
  /** Whole-window opacity, 0.55..1. */
  opacity: number
  /** Interface zoom scale factor, 0.75..1.4 (1 = 100%, v0.2.32 baseline). */
  uiScale?: number
  /** Accent color theme for the widget shell and controls. */
  accentTheme: AccentTheme
  /** Color theme mode: follow Windows ('system'), 'dark', or 'light'. */
  themeMode?: ThemeMode
  /** Window backdrop material on Windows 11 ('solid' | 'mica' | 'acrylic'). */
  backdropMaterial?: BackdropMaterial
  alwaysOnTop: boolean
  /** Corner used on first launch and by “reset position”. */
  corner: Corner
  /** Last dragged window coordinates, restored on launch if visible. */
  windowPosition?: { x: number; y: number } | null
  /** Main window width in DIP (clamped to MIN_WINDOW_WIDTH..MAX_WINDOW_WIDTH). */
  windowWidth?: number
  /** Main window fixed height in DIP, or null for automatic content-fitted height. */
  windowHeight?: number | null
  /** Per-section configuration for blocks popped out into standalone overlay windows. */
  detachedWindows?: Partial<Record<WidgetSection, DetachedWindowConfig>>
  /** Where the messenger block gets its data from. */
  messengerSource: MessengerSource
  /** Filter mode for Windows OS notifications ('messengers' only or 'all' apps). */
  systemNotificationFilter?: SystemNotificationFilter
  /** Display layout for messengers: per-service tabs or unified feed. */
  messengerView: MessengerView
  /** Number of messages displayed in the messenger widget (legacy fallback). */
  messengerLimit?: number
  /** Number of messages displayed per tab in 'tabs' view (1..15). */
  messengerTabLimit?: number
  /** Number of messages displayed in 'feed' view (1..15). */
  messengerFeedLimit?: number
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
  /** City/settlement used by the road traffic block. */
  trafficLocation: TrafficLocation
  /** Do Not Disturb mode settings (schedule, timer, fullscreen/game auto). */
  dnd: DndSettings
  /** Whether the first-run onboarding wizard has been completed. */
  onboardingCompleted?: boolean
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

export interface NewsDiscoverResult {
  url: string
  title: string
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

export interface SystemIntegrationStatus extends IntegrationStatus {
  access: SystemNotificationAccess
  running: boolean
}

export interface SystemNotificationItem {
  id: string
  toastId: number
  messenger: WebServiceId
  appName: string
  appId: string
  sender: string
  text: string
  receivedAt: string
}

export interface SystemNotificationsSnapshot {
  status: SystemIntegrationStatus
  items: SystemNotificationItem[]
}

export interface NotificationCapabilities {
  platform: string
  system: SystemIntegrationStatus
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
  sha256Url?: string | null
}

export type UpdateStage = 'idle' | 'downloading' | 'verifying' | 'extracting' | 'launching' | 'error'

export interface UpdateProgress {
  active: boolean
  stage: UpdateStage
  percent: number | null
  downloadedBytes: number
  totalBytes: number | null
  message: string
}

export interface LastUpdateStatus {
  status: 'success' | 'error'
  message: string
  timestamp: string
  logPath: string
  rolledBack?: boolean
  targetVersion?: string
}

export type MediaAction = 'playPause' | 'next' | 'previous' | 'toggleMute'

export interface MediaState {
  supported: boolean
  volume: number
  muted: boolean
  playing: boolean
  hasSession: boolean
  title: string
  artist: string
  positionSec: number
  durationSec: number
  updatedAtMs: number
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
    onChange: (callback: (settings: Settings) => void) => () => void
  }
  news: {
    fetch: (
      feeds: string[],
      limit?: number,
      priorities?: Record<string, NewsPriority>
    ) => Promise<NewsFetchResult>
    discover: (input: string) => Promise<NewsDiscoverResult>
  }
  horoscope: {
    fetch: (sign: ZodiacSign) => Promise<HoroscopeResult>
  }
  weather: {
    get: (location: WeatherLocation) => Promise<WeatherData>
    searchCities: (query: string) => Promise<WeatherCity[]>
  }
  traffic: {
    get: (location: TrafficLocation) => Promise<TrafficData>
    searchCities: (query: string) => Promise<TrafficCity[]>
  }
  dnd: {
    getStatus: () => Promise<DndStatus>
    setManual: (enabled: boolean) => Promise<DndStatus>
    startTimer: (preset: '1h' | 'morning') => Promise<DndStatus>
    clearTimer: () => Promise<DndStatus>
    onUpdate: (callback: (status: DndStatus) => void) => () => void
  }
  window: {
    hide: () => Promise<void>
    resetPosition: (corner: Corner) => Promise<void>
    /** Resize the widget to the measured content height (clamped in main). */
    setContentHeight: (height: number, force?: boolean) => Promise<void>
    /** Get current window bounds for interactive edge/corner resizing. */
    getBounds: () => Promise<WindowBounds>
    /** Update current window bounds during or at the end of interactive resizing. */
    setBounds: (
      bounds: WindowBounds,
      options?: { commit?: boolean; manualHeight?: boolean }
    ) => Promise<WindowBounds>
    /** Explicitly set main window width and fixed/auto height from Settings. */
    setSize: (width: number, height: number | null) => Promise<Settings>
    /** Pop a widget section out into its own standalone overlay window. */
    detachSection: (section: WidgetSection) => Promise<Settings>
    /** Return a detached widget section back into the main overlay window. */
    attachSection: (section: WidgetSection) => Promise<Settings>
    /** Show the main overlay window and open the settings modal. */
    openSettings: () => Promise<void>
    /** While hovering, the widget becomes fully opaque; false restores settings.opacity. */
    setHoverOpacity: (hovered: boolean) => Promise<void>
    /** Temporarily preview window opacity while dragging the slider; null restores normal mode. */
    previewOpacity: (opacity: number | null) => Promise<void>
    /** Temporarily preview UI scale while dragging the slider; null restores saved scale. */
    previewUiScale: (scale: number | null) => Promise<void>
  }
  integrations: {
    getNotificationCapabilities: () => Promise<NotificationCapabilities>
    requestSystemNotificationAccess: () => Promise<NotificationCapabilities>
    openSystemNotificationSettings: () => Promise<void>
  }
  systemNotifications: {
    start: () => Promise<SystemNotificationsSnapshot>
    stop: () => Promise<void>
    list: () => Promise<SystemNotificationsSnapshot>
    clear: (service?: WebServiceId) => Promise<void>
    onUpdate: (callback: (snapshot: SystemNotificationsSnapshot) => void) => () => void
  }
  webSessions: {
    list: () => Promise<WebSessionState[]>
    open: (service: WebServiceId) => Promise<void>
    clear: (service: WebServiceId) => Promise<void>
    logout: (service: WebServiceId) => Promise<void>
    onUpdate: (callback: (sessions: WebSessionState[]) => void) => () => void
  }
  media: {
    getState: () => Promise<MediaState>
    command: (action: MediaAction) => Promise<MediaState>
    setVolume: (volume: number) => Promise<MediaState>
    seek: (positionSec: number) => Promise<MediaState>
    focusSource: () => Promise<void>
    onUpdate: (callback: (state: MediaState) => void) => () => void
  }
  app: {
    getInfo: () => Promise<AppInfo>
    getAutoLaunch: () => Promise<boolean>
    setAutoLaunch: (enabled: boolean) => Promise<boolean>
    getResolvedTheme: () => Promise<ResolvedTheme>
    checkUpdates: () => Promise<UpdateInfo>
    installUpdate: (downloadUrl: string) => Promise<void>
    getUpdateProgress: () => Promise<UpdateProgress>
    onUpdateProgress: (callback: (progress: UpdateProgress) => void) => () => void
    getLastUpdateStatus: () => Promise<LastUpdateStatus | null>
    dismissLastUpdateStatus: () => Promise<void>
    openUpdateLog: () => Promise<void>
    openExternal: (url: string) => Promise<void>
    quit: () => Promise<void>
  }
  events: {
    /** Fired when “Настройки” is chosen from the tray menu. Returns an unsubscribe function. */
    onOpenSettings: (callback: () => void) => () => void
    onThemeChanged: (callback: (theme: ResolvedTheme) => void) => () => void
  }
}
