#!/usr/bin/env node
/**
 * Builds a self-contained docs/preview.html from the production renderer.
 * It injects a mock preload bridge, so the UI can be opened in any browser
 * without Electron. This is a visual demo only: no always-on-top, no OS
 * notifications, no real RSS. The messaging badge still says "Демо-данные".
 */
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const rendererDir = resolve('out/renderer')
const sourceHtml = await readFile(resolve(rendererDir, 'index.html'), 'utf8')

const scriptMatch = sourceHtml.match(/<script[^>]*src="([^"]+)"[^>]*><\/script>/)
const styleMatch = sourceHtml.match(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/)
if (!scriptMatch || !styleMatch) {
  throw new Error('Не найдены renderer script/style. Сначала выполните: npm run build')
}

const [js, css] = await Promise.all([
  readFile(resolve(rendererDir, scriptMatch[1].replace(/^\.\//, '')), 'utf8'),
  readFile(resolve(rendererDir, styleMatch[1].replace(/^\.\//, '')), 'utf8')
])

const now = new Date()
const iso = (minutesAgo) => new Date(now.getTime() - minutesAgo * 60_000).toISOString()
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

const settings = {
  rssFeeds: [
    'https://habr.com/ru/rss/news/?fl=ru',
    'https://www.kommersant.ru/RSS/news.xml',
    'https://www.theguardian.com/world/rss'
  ],
  zodiacSign: 'leo',
  opacity: 0.92,
  alwaysOnTop: true,
  corner: 'top-right',
  messengerSource: 'demo',
  hiddenMessengers: [],
  enabledWebSessions: [],
  hiddenSections: [],
  sectionOrder: ['messengers', 'news', 'weather', 'horoscope'],
  weatherLocation: {
    name: 'Москва',
    latitude: 55.7558,
    longitude: 37.6173,
    country: 'Россия',
    admin1: 'Москва',
    timezone: 'Europe/Moscow'
  }
}

const horoscopes = {
  aries: 'Овны, вам виртуозно удастся решить какой-то сложный организационный вопрос. Не откладывайте его на завтра — сейчас звёзды на вашей стороне.',
  taurus: 'Тельцы, день подходит для спокойных и практичных дел. Не спешите с выводами и уделите внимание деталям — они окажутся важнее, чем кажется.',
  gemini: 'Близнецы, вы отлично проведёте время, даже находясь на работе. Разговоры и новые знакомства принесут неожиданную пользу.',
  cancer: 'Раки, внимательно изучите все детали, прежде чем подписывать какие-то документы. Вечером стоит найти время для близких.',
  leo: 'Львы, обстоятельства позволят устроить свободный от дел день. Используйте паузу, чтобы восстановить силы и заняться тем, что давно ждало.',
  virgo: 'Девы, ваши деловые союзы сегодня сложатся особенно хорошо. Одна найденная ошибка сэкономит вам несколько часов.',
  libra: 'Весы, с людьми, с которыми вы только общались в социальных сетях, пора уже встретиться лично. Не откладывайте разговор.',
  scorpio: 'Скорпионы, интуиция подскажет, где скрыт настоящий мотив. Не спешите делиться планами — сначала проверьте факты.',
  sagittarius: 'Стрельцы, если рядом есть человек, чьим советам вы доверяете, то не отказывайтесь от его помощи. Сегодня она особенно кстати.',
  capricorn: 'Козероги, практичные шаги дадут ощутимый результат. Не берите дополнительную нагрузку без ясной выгоды и оставьте время на отдых.',
  aquarius: 'Водолеи, нестандартная идея может найти поддержку. Объясните её простыми словами — сегодня важнее союзники, чем споры.',
  pisces: 'Рыбы, ваша способность радоваться мелочам поможет справиться с любыми задачами. Несколько минут тишины будут ценнее совета.'
}

const previewHourly = Array.from({ length: 8 }, (_, index) => {
  const date = new Date(now.getTime() + index * 60 * 60 * 1000)
  const snowy = index === 3 || index === 4
  const time = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}T${String(date.getHours()).padStart(2, '0')}:00`
  return {
    time,
    temperature: -5 - index * 0.3,
    precipitationProbability: snowy ? 70 : 5,
    weatherCode: snowy ? 71 : 3
  }
})
const previewCurrentTime = `${today}T${String(now.getHours()).padStart(2, '0')}:00`
const previewWeather = {
  current: {
    time: previewCurrentTime,
    temperature: -5,
    apparentTemperature: -11,
    weatherCode: 3,
    windSpeed: 3.4,
    humidity: 80,
    isDay: true
  },
  hourly: previewHourly,
  daily: [{ date: today, weatherCode: 71, max: -3, min: -8, sunrise: '', sunset: '' }],
  fetchedAt: now.toISOString(),
  timezone: 'Europe/Moscow'
}

const mock = `
let previewSettings = ${JSON.stringify(settings)};
const previewHoroscopes = ${JSON.stringify(horoscopes)};
const previewWeather = ${JSON.stringify(previewWeather)};
window.widgetApi = {
  settings: {
    get: async () => previewSettings,
    save: async (patch) => { previewSettings = { ...previewSettings, ...patch }; return previewSettings; },
    reset: async () => previewSettings,
    onChange: () => () => {}
  },
  news: {
    fetch: async () => ({
      items: [
        { id: '1', title: 'На ноутбуках Nvidia RTX Spark можно запускать Ubuntu Linux в «нативном» режиме', link: 'https://habr.com/ru/', source: 'Хабр', publishedAt: '${iso(6)}' },
        { id: '2', title: 'Песков: Белоруссия проконсультируется с РФ при обсуждении транзита зерна', link: 'https://www.kommersant.ru/', source: 'Коммерсантъ', publishedAt: '${iso(18)}' },
        { id: '3', title: 'Минцифры уточнило правила отключения доменов за нарушения', link: 'https://habr.com/ru/', source: 'Хабр', publishedAt: '${iso(34)}' },
        { id: '4', title: 'Премьер Пакистана выразил надежду на восстановление авиасообщения с Россией', link: 'https://www.kommersant.ru/', source: 'Коммерсантъ', publishedAt: '${iso(51)}' },
        { id: '5', title: 'World leaders gather for climate talks as emissions gap widens', link: 'https://www.theguardian.com/', source: 'The Guardian', publishedAt: '${iso(76)}' }
      ],
      errors: [],
      fetchedAt: '${now.toISOString()}'
    })
  },
  horoscope: {
    fetch: async (sign) => {
      await new Promise((resolve) => setTimeout(resolve, 120));
      return {
        sign,
        date: '${today}',
        text: previewHoroscopes[sign],
        source: 'remote',
        provider: 'europaplus',
        fetchedAt: new Date().toISOString()
      };
    }
  },
  weather: {
    get: async (location) => ({ ...previewWeather, location }),
    searchCities: async (query) => [
      { id: 1, name: 'Москва', latitude: 55.7558, longitude: 37.6173, country: 'Россия', admin1: 'Москва', timezone: 'Europe/Moscow' },
      { id: 2, name: 'Санкт-Петербург', latitude: 59.9386, longitude: 30.3141, country: 'Россия', admin1: 'Санкт-Петербург', timezone: 'Europe/Moscow' },
      { id: 3, name: 'Казань', latitude: 55.7963, longitude: 49.1088, country: 'Россия', admin1: 'Татарстан', timezone: 'Europe/Moscow' }
    ].filter((city) => city.name.toLowerCase().includes(String(query).toLowerCase()))
  },
  integrations: {
    getNotificationCapabilities: async () => ({
      platform: 'browser',
      system: { available: false, configured: false, access: 'unsupported', running: false, reason: 'В browser-превью системные уведомления недоступны.' },
      matrix: { available: false, configured: false, reason: 'В browser-превью Matrix не подключён.' },
      telegram: { available: false, configured: false, reason: 'В browser-превью Telegram не подключён.' }
    }),
    requestSystemNotificationAccess: async () => ({
      platform: 'browser',
      system: { available: false, configured: false, access: 'unsupported', running: false, reason: 'В browser-превью системные уведомления недоступны.' },
      matrix: { available: false, configured: false, reason: 'В browser-превью Matrix не подключён.' },
      telegram: { available: false, configured: false, reason: 'В browser-превью Telegram не подключён.' }
    }),
    openSystemNotificationSettings: async () => {}
  },
  systemNotifications: {
    start: async () => ({ status: { available: false, configured: false, access: 'unsupported', running: false, reason: 'Недоступно в браузере' }, items: [] }),
    stop: async () => {},
    list: async () => ({ status: { available: false, configured: false, access: 'unsupported', running: false, reason: 'Недоступно в браузере' }, items: [] }),
    clear: async () => {},
    onUpdate: () => () => {}
  },
  webSessions: {
    list: async () => [
      { id: 'max', name: 'MAX', url: 'https://web.max.ru/', opened: false, unread: 0, messages: [], lastNotificationAt: null },
      { id: 'telegram', name: 'Telegram', url: 'https://web.telegram.org/k/', opened: false, unread: 0, messages: [], lastNotificationAt: null },
      { id: 'vk', name: 'ВКонтакте', url: 'https://vk.com/im', opened: false, unread: 0, messages: [], lastNotificationAt: null },
      { id: 'whatsapp', name: 'WhatsApp', url: 'https://web.whatsapp.com/', opened: false, unread: 0, messages: [], lastNotificationAt: null }
    ],
    open: async () => {},
    logout: async () => {},
    onUpdate: () => () => {}
  },
  window: {
    hide: async () => {},
    resetPosition: async () => {},
    setContentHeight: async () => {},
    getBounds: async () => ({ x: 0, y: 0, width: 380, height: 750 }),
    setBounds: async (b) => b,
    setSize: async (w, h) => { previewSettings = { ...previewSettings, windowWidth: w, windowHeight: h }; return previewSettings; },
    detachSection: async () => previewSettings,
    attachSection: async () => previewSettings,
    openSettings: async () => {},
    setHoverOpacity: async () => {},
    previewOpacity: async () => {}
  },
  app: {
    openExternal: async (url) => { window.open(url, '_blank', 'noopener'); },
    getInfo: async () => ({ version: '0.1.0-preview', platform: 'browser', hotkey: 'CommandOrControl+Shift+Space', userDataPath: '' }),
    getAutoLaunch: async () => false,
    setAutoLaunch: async () => false,
    getResolvedTheme: async () => 'dark',
    checkUpdates: async () => ({ available: false, currentVersion: '0.1.0-preview', latestVersion: '0.1.0-preview', releaseUrl: '', downloadUrl: null }),
    installUpdate: async () => {},
    getUpdateProgress: async () => ({ active: false, stage: 'idle', percent: null, downloadedBytes: 0, totalBytes: null, message: '' }),
    onUpdateProgress: () => () => {},
    getLastUpdateStatus: async () => null,
    dismissLastUpdateStatus: async () => {},
    openUpdateLog: async () => {}
  },
  events: { onOpenSettings: () => () => {} }
};
`

const encodedBundle = Buffer.from(js, 'utf8').toString('base64')
const loader = `<script>(function(){
  const start = () => {
    const bytes = Uint8Array.from(atob(${JSON.stringify(encodedBundle)}), (char) => char.charCodeAt(0));
    const code = new TextDecoder().decode(bytes);
    const blob = new Blob([code], { type: 'text/javascript' });
    const script = document.createElement('script');
    script.type = 'module';
    script.src = URL.createObjectURL(blob);
    document.head.appendChild(script);
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
})();</script>`

const inlined = sourceHtml
  .replace(styleMatch[0], `<style>${css}</style>`)
  .replace(scriptMatch[0], `<script>${mock}</script>${loader}`)
  .replace(
    "script-src 'self' 'unsafe-inline'",
    "script-src 'self' 'unsafe-inline' blob:"
  )
  .replace(
    '</head>',
    `<style>
      html { background: #05070c; }
      body {
        width: min(380px, 100vw) !important;
        height: min(750px, 100vh) !important;
        margin: 0 auto !important;
        background: radial-gradient(120% 100% at 10% 0%, #1b2a44 0%, #0b111e 48%, #05070c 100%) !important;
      }
      #root { width: 100%; height: 100%; }
    </style></head>`
  )
  .replace('<title>Pulse Overlay</title>', '<title>Pulse Overlay — browser preview</title>')

await writeFile(resolve('docs/preview.html'), inlined, 'utf8')
console.log('docs/preview.html written')
