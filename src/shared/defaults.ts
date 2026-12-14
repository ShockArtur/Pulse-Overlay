import type {
  AccentTheme,
  Corner,
  DndSettings,
  Settings,
  TrafficLocation,
  WeatherLocation,
  WebServiceId,
  WidgetSection,
  ZodiacSign
} from './types'

export const WINDOW_WIDTH = 380
export const WINDOW_HEIGHT = 750
export const MIN_WINDOW_WIDTH = 280
export const MAX_WINDOW_WIDTH = 760
export const MIN_WINDOW_HEIGHT = 220
export const MAX_WINDOW_HEIGHT = 1100

export const DEFAULT_UI_SCALE = 1
export const MIN_UI_SCALE = 0.75
export const MAX_UI_SCALE = 1.4

export const DETACHED_WINDOW_WIDTH = 380
export const DETACHED_WINDOW_HEIGHT = 320
export const MIN_DETACHED_WIDTH = 280
export const MIN_DETACHED_HEIGHT = 72

export const HOTKEY = 'CommandOrControl+Shift+Space'
export const HOTKEY_ALT = 'CommandOrControl+Shift+M'
export const HOTKEY_QUIT = 'CommandOrControl+Shift+Q'
export const HOTKEY_QUIT_ALT = 'CommandOrControl+Alt+Q'

export const NEWS_REFRESH_OPTIONS_SEC = [
  5, 10, 15, 20, 25, 30, 45, 60, 90, 120, 180, 240, 300, 360, 420, 480, 540, 600
] as const
export const DEFAULT_NEWS_REFRESH_SEC = 300
export const NEWS_REFRESH_MS = DEFAULT_NEWS_REFRESH_SEC * 1000
export const HOROSCOPE_TTL_MS = 24 * 60 * 60 * 1000

export const DEFAULT_NEWS_LIMIT = 5
export const MIN_NEWS_LIMIT = 1
export const MAX_NEWS_LIMIT = 15

export const DEFAULT_MESSENGER_LIMIT = 5
export const DEFAULT_MESSENGER_TAB_LIMIT = 3
export const DEFAULT_MESSENGER_FEED_LIMIT = 5
export const MIN_MESSENGER_LIMIT = 1
export const MAX_MESSENGER_LIMIT = 15

export const DEFAULT_RSS_FEEDS = [
  'https://t.me/if_market_news',
  'https://t.me/bbbreaking',
  'https://habr.com/ru/rss/news/?fl=ru',
  'https://www.kommersant.ru/RSS/news.xml',
  'https://www.theguardian.com/world/rss'
]

export const DEFAULT_WEATHER_LOCATION: WeatherLocation = {
  name: 'Москва',
  latitude: 55.7558,
  longitude: 37.6173,
  country: 'Россия',
  admin1: 'Москва',
  timezone: 'Europe/Moscow'
}

export const DEFAULT_TRAFFIC_LOCATION: TrafficLocation = {
  name: 'Москва',
  regionId: 213,
  subtitle: 'Москва и Московская область',
  latitude: 55.7558,
  longitude: 37.6173
}

export const DEFAULT_DND_SETTINGS: DndSettings = {
  enabled: false,
  until: null,
  scheduleEnabled: false,
  scheduleStart: '23:00',
  scheduleEnd: '08:00',
  fullscreenAuto: true
}

export const ZODIAC_META: Record<ZodiacSign, { label: string; glyph: string; dates: string }> = {
  aries: { label: 'Овен', glyph: '♈', dates: '21.03–19.04' },
  taurus: { label: 'Телец', glyph: '♉', dates: '20.04–20.05' },
  gemini: { label: 'Близнецы', glyph: '♊', dates: '21.05–20.06' },
  cancer: { label: 'Рак', glyph: '♋', dates: '21.06–22.07' },
  leo: { label: 'Лев', glyph: '♌', dates: '23.07–22.08' },
  virgo: { label: 'Дева', glyph: '♍', dates: '23.08–22.09' },
  libra: { label: 'Весы', glyph: '♎', dates: '23.09–22.10' },
  scorpio: { label: 'Скорпион', glyph: '♏', dates: '23.10–21.11' },
  sagittarius: { label: 'Стрелец', glyph: '♐', dates: '22.11–21.12' },
  capricorn: { label: 'Козерог', glyph: '♑', dates: '22.12–19.01' },
  aquarius: { label: 'Водолей', glyph: '♒', dates: '20.01–18.02' },
  pisces: { label: 'Рыбы', glyph: '♓', dates: '19.02–20.03' }
}

export const CORNER_LABELS: Record<Corner, string> = {
  'top-left': 'Слева сверху',
  'top-right': 'Справа сверху',
  'bottom-left': 'Слева снизу',
  'bottom-right': 'Справа снизу'
}

export const SECTION_LABELS: Record<WidgetSection, string> = {
  messengers: 'Мессенджеры',
  media: 'Медиа',
  timer: 'Таймер',
  news: 'Новости',
  weather: 'Погода',
  traffic: 'Пробки',
  horoscope: 'Гороскоп'
}

export const MESSENGER_SOURCE_LABELS = {
  demo: 'Демо-данные',
  web: 'WEB',
  system: 'Система (Windows)',
  matrix: 'Matrix / mautrix'
} as const

export const WEB_SERVICE_META: Record<
  WebServiceId,
  { name: string; url: string; partition: string }
> = {
  max: { name: 'MAX', url: 'https://web.max.ru/', partition: 'persist:pulse-web-max' },
  telegram: {
    name: 'Telegram',
    url: 'https://web.telegram.org/k/',
    partition: 'persist:pulse-web-telegram'
  },
  vk: { name: 'ВКонтакте', url: 'https://web.vk.me/', partition: 'persist:pulse-web-vk' },
  whatsapp: {
    name: 'WhatsApp',
    url: 'https://web.whatsapp.com/',
    partition: 'persist:pulse-web-whatsapp'
  }
}

export const ACCENT_THEME_META: Record<
  AccentTheme,
  { label: string; color: string }
> = {
  cyan: { label: 'Голубой', color: '#67e8f9' },
  violet: { label: 'Фиолетовый', color: '#c4b5fd' },
  emerald: { label: 'Изумрудный', color: '#6ee7b7' },
  amber: { label: 'Янтарный', color: '#fcd34d' },
  rose: { label: 'Розовый', color: '#fda4af' }
}

export const RELEASE_NOTES = {
  version: '0.2.39',
  features: [
    'Мессенджеры: Web-сессии, уведомления ОС Windows (WinRT) или демо-режим с сохранением истории на диск',
    'Медиа: мини-блок управления воспроизведением (назад, запуск/пауза, вперёд), громкостью Windows и таймлайном трека',
    'Помодоро и таймер: отдельный блок дашборда с двумя независимыми таймерами и индикатором времени в шапке',
    'Новости: безлимитные RSS/Atom-ленты и Telegram-каналы с папками и приоритетами',
    'Погода и Пробки по выбранному населённому пункту, а также ежедневный гороскоп',
    'Режим «Не беспокоить» по таймеру, расписанию и в полноэкранных приложениях/играх'
  ],
  updates: [
    'Таймер и Помодоро: добавлено поле часов (0–48 ч), лимиты 60 мин и 60 сек, формат ЧЧ:ММ:СС при отсчёте от 1 часа и компактный ввод с клавиатуры без спинбоксов',
    'Таймер: расширено поле секунд (двузначные числа больше не обрезаются), а полоса прогресса привязана к текущему запущенному отсчёту и не скачет при редактировании времени',
    'Таймер и Помодоро: добавлено поле секунд (0–59 с), автопереключение блока на сработавший формат и перенесён счётчик сессий внутрь карточки Помодоро рядом с выбором фазы',
    'Помодоро и таймер: добавлен компактный переключатель форматов (без сброса активного отсчёта), трёхкратное моргание блока и индикатора в шапке при завершении, а также продлённый звуковой сигнал до окончания моргания',
    'Помодоро и таймер: вынесены в полноценный блок на одном уровне с новостями и погодой — блок можно скрывать, перетаскивать и выносить в отдельное окно, а время продолжает идти в шапке',
    'Медиа: убрана кнопка «Остановить», регулировка громкости перенесена сразу после кнопок управления, а ниже добавлен интерактивный таймлайн трека (SMTC)',
    'Мессенджеры: иконка фильтра заменена на воронку, убрана кнопка скрытия вкладок, а высота списка теперь фиксируется по лимиту сообщений в настройках без скачков при переключении вкладок',
    'Помодоро и таймер: объединены в один компактный блок с полностью независимым состоянием — переключение или настройка одного больше не сбрасывает другой',
    'Мессенджеры: убрано лишнее пустое пространство под списком сообщений — высота блока теперь плотно подстраивается под выбранный лимит',
    'Мессенджеры (web-сессии): полностью убраны карточки-заглушки «Новых сообщений: N» — счётчик остаётся только на вкладках, а старый шум автоматически очищается из истории',
    'ВКонтакте: исправлен разбор личных сообщений («Имя Фамилия → текст») и бесед («Название беседы → Автор: текст») без попадания служебных подписей в заголовок',
    'Медиа: исправлено перетаскивание ползунка громкости — при захвате ползунка больше не тянется вся карточка блока',
    'Компактный блок «Медиа»: переключение треков вперёд/назад, запуск/пауза, остановка, ползунок громкости и кнопка отключения звука (через Windows SMTC и CoreAudio)',
    'ВКонтакте (web-сессии): исправлена синхронизация сообщений — добавлены перехват Notification.requestPermission и navigator.permissions.query, учёт setAppBadge, расширенный парсинг заголовка и DOM-синхронизация непрочитанных чатов',
    'Мини-таймер Помодоро и простой таймер обратного отсчёта в шапке рядом с DND: пресеты 25/5, 50/10, 15/3, свои интервалы, звуковое оповещение и плашка времени в шапке',
    'Эффект стекла (Windows 11): исправлена работа Mica и Acrylic — включены thickFrame, нативное скругление углов и сброс Win32-региона'
  ]
} as const

export function createDefaultSettings(): Settings {
  return {
    rssFeeds: [...DEFAULT_RSS_FEEDS],
    newsGroups: [],
    activeNewsGroupId: null,
    newsFeedPriorities: {},
    newsLimit: DEFAULT_NEWS_LIMIT,
    newsRefreshSec: DEFAULT_NEWS_REFRESH_SEC,
    zodiacSign: 'leo',
    opacity: 0.92,
    uiScale: DEFAULT_UI_SCALE,
    accentTheme: 'cyan',
    themeMode: 'system',
    backdropMaterial: 'solid',
    alwaysOnTop: true,
    corner: 'top-right',
    windowPosition: null,
    windowWidth: WINDOW_WIDTH,
    windowHeight: null,
    detachedWindows: {},
    messengerSource: 'demo',
    systemNotificationFilter: 'messengers',
    messengerView: 'tabs',
    messengerLimit: DEFAULT_MESSENGER_LIMIT,
    messengerTabLimit: DEFAULT_MESSENGER_TAB_LIMIT,
    messengerFeedLimit: DEFAULT_MESSENGER_FEED_LIMIT,
    hiddenMessengers: [],
    enabledWebSessions: [],
    hiddenSections: [],
    sectionOrder: ['messengers', 'media', 'timer', 'news', 'weather', 'traffic', 'horoscope'],
    weatherLocation: { ...DEFAULT_WEATHER_LOCATION },
    trafficLocation: { ...DEFAULT_TRAFFIC_LOCATION },
    dnd: { ...DEFAULT_DND_SETTINGS },
    onboardingCompleted: false,
    seenAppVersion: null
  }
}
