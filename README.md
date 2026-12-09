# Pulse Overlay

Компактный always-on-top виджет для рабочего стола Windows 10/11: сообщения из мессенджеров, свежие RSS-новости и Telegram-каналы, погода и ежедневный гороскоп в одном полупрозрачном окне.

- **Скачать готовую сборку (`setup.exe` или `Pulse-Overlay-portable.zip`):** [GitHub Releases](https://github.com/ShockArtur/Pulse-Overlay/releases/latest)
- **Стек:** **Electron + React 19 + TypeScript + Tailwind CSS 4** (архитектура окон и IPC совместима с будущим переходом на Tauri v2).

![Pulse Overlay](docs/real-app.png)

> Реальный запуск Electron в этой сессии: окно 380×750, настоящие RSS-новости и гороскоп Europa Plus. Сообщения в блоке мессенджеров — демо, это отмечено бейджем «Демо-данные».

---

## Быстрый старт

Требования: **Node.js >= 22.12** (проверено на Node 26), npm, Windows 10/11 (основная целевая платформа).

```bash
npm install
npm run dev
```

`npm run dev` запускает Vite-сервер и Electron-окно. Это НЕ `npm run tauri dev`: Tauri в этом окружении недоступен.

Для исходников самый простой запуск на Windows — двойной клик по [start.cmd](start.cmd): он очищает `ELECTRON_RUN_AS_NODE` и запускает собранный `dist/win-unpacked/Pulse Overlay.exe` либо dev-режим. В portable-сборке используйте обычный `Pulse Overlay Launcher.exe`.

Если `npm install` не смог скачать бинарник Electron (сеть/GitHub rate limit), установите его отдельно:

```bash
node node_modules/electron/install.js
# при необходимости: ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
```

### Browser-превью без Electron

Если Electron в текущей сессии не стартует, UI можно открыть в любом браузере:

```bash
npm run build
npm run preview:web
start docs\preview.html
```

`docs/preview.html` — автономный файл с мок-данными (демо-сообщения, демо-новости, Europa Plus-гороскоп). Это только визуальный предпросмотр: без always-on-top, трея и реальных уведомлений. Файл не требует локального сервера.

Для переноса на другой ПК: распакуйте portable-архив и запустите **`Pulse Overlay Launcher.exe`** — это обычный exe, без cmd. Он добавляет `--no-sandbox --disable-gpu`, необходимые в restricted/VDI-сессиях. `Pulse Overlay.cmd` остаётся резервным вариантом. npm, Rust и Edge для этого не нужны — внутри Electron со своим Chromium.

Другие команды:

```bash
npm run typecheck     # tsc для main/preload и renderer
npm run build         # typecheck + production-сборка в ./out
npm start             # preview уже собранного приложения
npm run pack          # распакованная сборка через electron-builder
npm run dist          # установщик Windows (NSIS)
npm run app           # запустить уже собранный dist/win-unpacked
npm run preview:web   # автономный docs/preview.html для браузера
npm run refs          # обновить ./references (git clone → tarball fallback)
```

После запуска окно появляется в правом верхнем углу экрана размером **380×750 px**, без рамки, поверх остальных окон. Скрыть/показать — `Ctrl+Shift+Space` (резерв `Ctrl+Shift+M`), полностью выйти — `Ctrl+Shift+Q` (резерв `Ctrl+Alt+Q`), кнопка `×` в header, иконка трея или закрытие из панели задач.

---

## Что реализовано

| Блок | Статус | Детали |
|---|---|---|
| Окно-оверлей | ✅ | `frame:false`, `transparent:true`, `alwaysOnTop` с уровнем `screen-saver`, `skipTaskbar`, позиция top-right, drag за header |
| Glassmorphism UI | ✅ | Тёмный «стеклянный» фон, градиенты, blur-карточки, анимации; прозрачность всего окна 55–100% через `setOpacity`; при наведении окно становится полностью непрозрачным. Целые блоки «Мессенджеры», «Новости», «Погода», «Гороскоп» скрываются в настройках или кнопкой в заголовке блока |
| Динамическая высота | ✅ | Окно подстраивается под видимые блоки (200–750 px), при открытии настроек временно разворачивается; для нижних углов сохраняется нижняя привязка |
| Порядок блоков | ✅ | Drag-and-drop карточек, порядок хранится в `sectionOrder`; иконки скрытых блоков в нижней панели возвращают их одним кликом |
| Сворачивание/скрытие | ✅ | Глобальный shortcut `Ctrl+Shift+Space`, кнопка в header, пункт трея |
| Системный трей | ✅ | Показать/скрыть, настройки, сброс позиции, выход; окно также имеет запись в панели задач и кнопку `×` как fallback, если трей скрыт |
| Мессенджеры | ✅ web-сессии + демо | 4 сервиса (MAX, Telegram, ВКонтакте `web.vk.me`, WhatsApp), два формата отображения (**Вкладки** и **Единая лента**), очистка уведомлений, скрытие окон при закрытии на `×`, 1.2с красная индикация новых сообщений без прозрачности |
| Режим А (ОС) | 🧩 заготовка | `NotificationSource` seam + capability probe; нативный WinRT-мост не собран (см. ниже) |
| Режим Б (Matrix/Telegram) | 🧩 заготовка | `Matrix`/`GramJS` seam в `notificationService.ts` + capability probe по env |
| Новости и Telegram | ✅ | `rss-parser` в main-процессе + парсинг публичных Telegram-каналов (`https://t.me/...`), настройка числа строк (`1–15`) и интервала автообновления (`5 сек – 10 мин`), 1.2с подсветка свежих новостей |
| Погода | ✅ | Open-Meteo без ключа: текущая/ощущаемая температура, состояние, ветер, влажность, максимум/минимум и ближайшее окно осадков. Поиск города в настройках, кэш на 10 минут |
| Гороскоп | ✅ | Europa Plus API (русский ежедневный прогноз), тёмный модал с сеткой знаков, кэш `localStorage` v2 на 24 ч + утренний refresh, локальный русский резерв |
| Настройки и обновления | ✅ | 3 вкладки (*Общие*, *Мессенджеры*, *Контент*), 5 цветовых тем акцента, живой предпросмотр прозрачности, тумблер автозапуска Windows, кнопка закрепления `Pin`, проверка и автоустановка обновлений из GitHub Releases; профиль хранится в `%LOCALAPPDATA%\PulseOverlay\profile-v1` |
| Безопасность | ✅ / ⚠️ | `contextIsolation`, `webPreferences.sandbox`, preload-мост с белым списком IPC, проверка URL, CSP. В лаунчерах для restricted/VDI-сессий Chromium запускается с `--no-sandbox` — это компромисс, см. README |

### Проверка в этом окружении

- `npm run typecheck` — без ошибок;
- `npm run build` — успешно (main/preload/renderer);
- smoke-тест backend-логики: 5 новостей из 3 RSS-лент; Europa Plus API отдал русский прогноз для `leo` и `aries` (провайдер `europaplus`, ~200 мс);
- UI проверен при точном viewport 380×750: `mainScrollHeight === clientHeight`, горизонтального/вертикального переполнения нет;
- модал гороскопа проверен: переключение Овен/Лев переключает текст и сохраняет знак;
- **реальный Electron-запуск проверен**: окно создаётся, RSS и гороскоп загружаются (см. `docs/real-app.png`); `npm run dev` работает;
- Open-Meteo проверен: геокодинг «Казань» и прогноз для Москвы отдают текущую температуру, 48 часовых точек и 2 дня;
- `electron-builder --dir --win` — успешно, артефакт `dist/win-unpacked/Pulse Overlay.exe`, `app.asar` ≈ 1.6 МБ.

Для запуска в этой конкретной сессии пришлось обойти две инфраструктурные проблемы: `ELECTRON_RUN_AS_NODE=1` и недоступный для записи старый профиль Chromium. Профиль теперь портативный (`pulse-profile`), а лаунчеры добавляют `--no-sandbox`; без этого Electron падал до `app.whenReady()`.

### Если приложение не запускается

1. **Проверьте `ELECTRON_RUN_AS_NODE`.** Если переменная равна `1`, Electron работает как Node и падает на `app.setName`:
   ```powershell
   $env:ELECTRON_RUN_AS_NODE
   Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
   npm run dev
   ```
   `npm run dev` и `start.cmd` уже очищают её для дочернего процесса. Если приложение запускается из другого лаунчера, удалите переменную в его окружении.
2. **Запускайте через лаунчер, а не технический core.** В restricted/VDI-сессиях Chromium sandbox может падать с `0x80000003`; `Pulse Overlay Launcher.exe` внутри portable-сборки (а также [start.cmd](start.cmd) для dev) добавляет `--no-sandbox --disable-gpu`. Прямой запуск `Pulse Overlay.exe` в такой сессии может не открыть окно.
3. **Проверьте режим совместимости.** Если обычный лаунчер не помогает, запустите [start-compat.cmd](start-compat.cmd) — он использует `--no-sandbox --disable-gpu` и пишет лог. Это менее безопасно, поэтому только как диагностический/аварийный вариант.
4. **Посмотрите лог.** Запустите [start-debug.cmd](start-debug.cmd) — он пишет `%TEMP%\pulse-overlay.log` и оставляет консоль открытой. Либо в PowerShell:
   ```powershell
   $env:ELECTRON_ENABLE_LOGGING = '1'
   .\node_modules\electron\dist\electron.exe . --enable-logging=stderr
   ```
   Ошибки до `app.whenReady()` (включая `ELECTRON_RUN_AS_NODE`) теперь печатаются понятным сообщением.
5. **SmartScreen.** Сборка не подписана: при первом запуске `Pulse Overlay.exe` Windows может показать «Windows protected your PC» → «More info» → «Run anyway».
6. **Если Electron не стартует даже пустым приложением** (код `-2147483645` / `-36861`), проверьте профиль и запускайте через лаунчер. Как резерв откройте `docs/preview.html` в браузере или перенесите portable-сборку на другой ПК.

---

## Структура

```text
.
├── build/                      # icon.png / icon.ico для electron-builder
├── docs/                       # real-app.png, preview.html, settings.png, horoscope.png
├── launchers/                  # Pulse Overlay Launcher.exe + fallback .cmd + README.txt
├── resources/                  # tray.png и icon.png, копируются в packaged app
├── scripts/
│   ├── build-web-preview.mjs   # автономный docs/preview.html
│   ├── fetch-references.mjs    # shallow clone референсов + tarball fallback
│   ├── generate-icons.py       # перегенерация иконок (Pillow)
│   ├── launch-packaged.mjs     # npm run app
│   └── run-electron-vite.mjs   # npm run dev/start с очисткой env и NO_SANDBOX
├── src/
│   ├── shared/
│   │   ├── types.ts            # Settings, IPC WidgetApi, News/Horoscope типы
│   │   └── defaults.ts         # дефолты, размеры окна, hotkey, zodiac meta
│   ├── main/
│   │   ├── index.ts            # lifecycle, single instance, tray, hotkey
│   │   ├── window.ts           # frameless/transparent/alwaysOnTop, позиция
│   │   ├── tray.ts             # меню трея
│   │   ├── settings.ts         # JSON-хранилище + валидация
│   │   ├── news.ts             # загрузка/парсинг RSS в main
│   │   ├── weather.ts          # Open-Meteo: прогноз и геокодинг города
│   │   ├── horoscope.ts        # запрос Horoscope API
│   │   ├── webSessions.ts      # окна входа, cookies, Notification-мост
│   │   ├── integrations.ts     # capability probe без утечки секретов
│   │   └── ipc.ts              # типизированные IPC-хендлеры
│   ├── preload/
│   │   ├── index.ts            # contextBridge → window.widgetApi
│   │   └── webSession.ts       # Notification patch для web-клиентов
│   └── renderer/
│       ├── index.html
│       └── src/
│           ├── App.tsx
│           ├── components/     # Header, MessengerWidget, NewsWidget, WeatherWidget, HoroscopeWidget, HoroscopeModal, SettingsModal, WebConnections
│           ├── hooks/          # useNews, useWeather, useHoroscope, useMessengerFeed
│           ├── services/       # notificationService.ts (demo/web/system/matrix)
│           ├── data/           # fallback-гороскопы
│           ├── utils/          # форматирование, источник гороскопа, погодные коды/осадки
│           └── styles/global.css
├── references/                 # shallow snapshots, в .gitignore
├── electron.vite.config.ts
├── electron-builder.yml
├── start.cmd                   # запуск с очисткой ELECTRON_RUN_AS_NODE
├── start-debug.cmd             # запуск с логом в %TEMP%
├── start-compat.cmd            # --no-sandbox --disable-gpu для restricted-сессий
├── LICENSE
└── README.md
```

---

## Настройки

Нажмите шестерёнку в header или выберите **«Настройки…»** в трее.

![Настройки виджета](docs/settings.png)

Сохраняются в:

- **Windows (portable):** `pulse-profile\settings.json` рядом с `Pulse Overlay.exe`
- **Windows (fallback):** `%LOCALAPPDATA%\PulseOverlay\profile-v1\settings.json`
- **macOS:** `~/Library/Application Support/Pulse Overlay/settings.json`
- **Linux:** `~/.config/Pulse Overlay/settings.json`

Профиль Chromium изолирован в `pulse-profile` рядом с приложением (в dev — в корне проекта). Если папка недоступна для записи (например, установка в Program Files), используется `%LOCALAPPDATA%\PulseOverlay\profile-v1`. При первом запуске `settings.json` мигрирует из старого `%APPDATA%\Pulse Overlay`, если он читается.

Схема:

```json
{
  "rssFeeds": [
    "https://habr.com/ru/rss/news/?fl=ru",
    "https://www.kommersant.ru/RSS/news.xml",
    "https://www.theguardian.com/world/rss"
  ],
  "zodiacSign": "leo",
  "opacity": 0.92,
  "alwaysOnTop": true,
  "corner": "top-right",
  "messengerSource": "demo",
  "hiddenMessengers": [],
  "enabledWebSessions": [],
  "hiddenSections": [],
  "sectionOrder": ["messengers", "news", "weather", "horoscope"],
  "weatherLocation": {
    "name": "Москва",
    "latitude": 55.7558,
    "longitude": 37.6173,
    "country": "Россия",
    "admin1": "Москва",
    "timezone": "Europe/Moscow"
  }
}
```

Допустимые значения: `opacity` — 0.55…1, `corner` — `top-left | top-right | bottom-left | bottom-right`, `messengerSource` — `demo | web | system | matrix`, `hiddenMessengers` — массив из `max | telegram | vk | whatsapp`, `enabledWebSessions` — массив из `max | telegram | vk | whatsapp`, `hiddenSections` — массив из `messengers | news | weather | horoscope`, `sectionOrder` — порядок этих же блоков. Запись атомарная (temp + rename), значения нормализуются в main-процессе. Свёрнутость полосы вкладок хранится отдельно в `localStorage` (`pulse:messenger-tabs-collapsed`).

---

## Новости и гороскоп

### RSS

Сеть и парсинг выполняются в **main-процессе**, поэтому renderer не упирается в CORS. `rss-parser` парсит RSS/Atom, результаты объединяются, дедуплицируются по ссылке и сортируются по дате; показываются 5 самых свежих. Таймаут — 15 секунд на ленту, лимит тела — 8 МБ.

Источники по умолчанию: **Habr**, **Коммерсантъ** и **The Guardian World**. Список редактируется в настройках (до 8 лент). Клик по заголовку или иконке источника открывает статью в отдельном встроенном окне `Pulse — источник` (не зависит от системного браузера и работает в restricted-сессиях).

Дефолтные ленты:

- Habr — `https://habr.com/ru/rss/news/?fl=ru`
- Коммерсантъ — `https://www.kommersant.ru/RSS/news.xml`
- The Guardian World — `https://www.theguardian.com/world/rss`

Автообновление — каждые 15 минут (`NEWS_REFRESH_MS` в `src/shared/defaults.ts`), плюс кнопка ручного обновления.

### Погода

Блок использует **Open-Meteo** — бесплатный API без ключа:

- текущая температура и «ощущается как»;
- состояние по WMO-коду (ясно, пасмурно, снег, дождь, гроза);
- ветер, влажность, максимум/минимум на день;
- ближайшее окно осадков в формате «Слабый снег с 17:00 до 18:00»;
- кэш в `localStorage` на 10 минут.

Город выбирается в **Настройки → Погода**: поиск идёт через Open-Meteo Geocoding, результаты показывают регион и страну. По умолчанию — Москва. Запросы выполняются в main-процессе, координаты валидируются.

### Гороскоп

![Гороскоп: модал с сеткой знаков](docs/horoscope.png)

Основной источник — **Europa Plus** (`https://europaplus.ru/api/horoscope?sign=lev`). Это тот же публичный JSON, который использует страница `europaplus.ru/horoscope`: поле `data.type.today` содержит короткий ежедневный прогноз на русском. Для каждого знака используется код сайта (`oven`, `telec`, `bliznecy`, `rak`, `lev`, `deva`, `vesy`, `scorpio`, `strelec`, `rozeyrog`, `vodoley`, `ryby`).

Логика:

1. запрос идёт из main-процесса и **только** к Europa Plus; при connect-timeout выполняется до 3 попыток;
2. renderer кэширует результат в `localStorage` по ключу `pulse:horoscope:v2:<sign>`;
3. в кэш попадают только ответы `provider: europaplus` — английские fallback-ответы больше не могут подменить русский текст;
4. кэш валиден 24 часа, относится к текущей локальной дате и, если сейчас после 06:00, был получен после 06:00. Это защищает от «вчерашнего» прогноза, загруженного сразу после полуночи;
5. проверка устаревания выполняется каждые 30 минут, плюс кнопка ручного обновления;
6. старые ключи `pulse:horoscope:v1:*` удаляются при запуске, чтобы старые английские ответы не показывались снова.

Если Europa Plus недоступен, показывается свежий кэш либо локальный русский резерв с явной пометкой. Модал позволяет переключить знак зодиака (настройка сохраняется в `settings.json`) и показывает ссылку на источник.

**Про контент и оформление.** Текст гороскопа принадлежит Europa Plus; endpoint не документирован как публичный API со SLA и может измениться. Для личного виджета мы используем его с видимой ссылкой «Европа Плюс»; для публичного/коммерческого распространения нужно получить разрешение правообладателя. Оформление модала — собственная интерпретация присланного референса (светлая карточка, сетка знаков), без копирования вёрстки, логотипов и ассетов сайта. См. [europaplus.ru/horoscope](https://europaplus.ru/horoscope).

**Атрибуция:** данные Europa Plus используются с видимой ссылкой «Европа Плюс» в блоке гороскопа и в этом README. См. [europaplus.ru/horoscope](https://europaplus.ru/horoscope).

---

## Подключение реальных мессенджеров

Для MAX, Telegram, VK и WhatsApp нет одного универсального API. Нужно выбрать способ авторизации:

| Сервис | Официальный путь | Ограничение |
|---|---|---|
| **MAX** | Bot API, токен из [business.max.ru](https://business.max.ru) | Бот видит чаты, куда его добавили; пользовательского API для личных диалогов нет |
| **Telegram** | GramJS/MTProto с `api_id`, `api_hash` и сессией пользователя | Нужен интерактивный вход по телефону и хранение секретов в main-процессе |
| **ВКонтакте** | OAuth access token с правами `messages` + `messages.getConversations` | Нужен токен пользователя/сообщества; текст личных сообщений доступен |
| **WhatsApp** | WhatsApp Cloud API (Meta) | Официально — только бизнес-номер и шаблоны; личные чаты недоступны |
| **Все четыре** | Встроенные web-сессии (QR/телефон), как в Ferdium | Неофициально, нестабильные DOM-селекторы; WhatsApp/Telegram могут ограничивать автоматизацию |

Без токенов или входа в аккаунт подключение невозможно — приложение не может «само» получить личные сообщения.

### Web-сессии (реализовано)

1. Откройте **Настройки → Источник сообщений → Web-сессии**.
2. В разделе «Web-сессии» нажмите **«Войти»** у MAX, Telegram, VK или WhatsApp.
3. Войдите в официальном web-клиенте (QR/телефон/пароль). Cookies сохраняются в постоянной partition внутри `pulse-profile`.
4. Окно входа можно свернуть — web-клиент продолжит работать в фоне; кнопка «Открыть» в настройках вернёт его. Кнопка «Выйти» удаляет cookies и локальные данные сессии.
5. Сохраните настройки — виджет начнёт показывать уведомления из web-сессий. Подключённые сервисы запоминаются в `enabledWebSessions` и при следующем запуске восстанавливаются скрыто (без всплывающих окон).
6. При выходе приложение явно сохраняет cookies, localStorage и IndexedDB; профиль можно переносить вместе с папкой `pulse-profile`.

Ограничения текущей реализации:

- перехватываются **новые** системные `Notification`/`ServiceWorkerRegistration.showNotification`; история чатов и старые непрочитанные не импортируются;
- web-клиенты должны сами вызывать Notification API; если сервис рисует только внутренние toast-уведомления, текст может не появиться;
- **native transparency отключена**: в этой Windows-сессии прозрачное Electron-окно принимает мышь, но его содержимое не композитится. Используется сплошной тёмный фон + `setOpacity`; на обычном desktop можно вернуть `transparent:true` в `src/main/window.ts`;
- высота окна подстраивается под видимые блоки: renderer измеряет содержимое и вызывает `window.setContentHeight`, main ограничивает высоту 200–750 px; при открытых настройках окно временно разворачивается до 750 px;
- порядок блоков меняется drag-and-drop; скрытые блоки доступны иконками в нижней панели;
- для стабильности web-окон используется `--disable-gpu` в лаунчерах; принудительное `app.disableHardwareAcceleration()` убрано;
- закрытие окна входа сворачивает его в панель задач, а не уничтожает сессию;
- при падении renderer web-клиента приложение автоматически перезагружает окно до двух раз;
- для MAX web-версия работает через `web.max.ru`, для Telegram — `web.telegram.org/k`, VK — `vk.com/im`, WhatsApp — `web.whatsapp.com`;
- это неофициальная автоматизация: сервисы могут менять DOM/поведение или ограничивать вход. Для стабильного production-варианта используйте официальные API.

Демо-источник находится в `src/renderer/src/services/notificationService.ts`. В нём уже есть интерфейс `NotificationSource` и две функции-заглушки:

```ts
startSystemNotificationSource(onMessage)   // Режим А
startMatrixNotificationSource(onMessage)   // Режим Б
```

`connect(source)` умеет:
1. запросить capability probe из main-процесса;
2. подключить адаптер, если он доступен;
3. при ошибке откатиться на демо и показать причину в UI (badge + предупреждение).

`notificationService` также принимает поток `IncomingMessage` и автоматически группирует его по мессенджерам, оставляя 3 последних сообщения.

### Режим А — системные уведомления ОС

Сейчас `system.available === false`: нативный мост намеренно не включён, чтобы не обещать работающий перехват уведомлений без разрешений ОС.

**Windows (WinRT `UserNotificationListener`):**

1. Создайте отдельный helper (C#/WinRT) или Node-аддон, который вызывает:
   - `UserNotificationListener.Current.RequestAccessAsync()` — пользователь должен разрешить доступ;
   - `GetNotificationsAsync(NotificationKinds.Toast)`;
   - отдаёт JSON-события в main-процесс (stdin/stdout, named pipe или localhost WebSocket).
2. Для unpackaged Electron-приложения WinRT listener требует package identity/capability `userNotificationListener`. Практичный путь — sparse package/MSIX либо подписанный helper. Проверьте это до релиза.
3. В main добавьте модуль `notification-bridge.ts`, фильтруйте уведомления по AUMID/DisplayName приложений (`MAX`, `Telegram`, `VK`, `WhatsApp`) и отправляйте нормализованный `IncomingMessage` в renderer через `webContents.send`.
4. В preload добавьте подписку **только на фиксированный канал** (по образцу `events.onOpenSettings`).
5. В `startSystemNotificationSource` замените `throw` на подписку и возврат cleanup-функции. `integrations.ts` должен вернуть `system.available: true`, если helper запущен.
6. На macOS публичного API чтения Notification Center нет; для production используйте прямой API мессенджера (Режим Б) или подписанный helper с Accessibility-разрешением. Не полагайтесь на чтение приватной базы Notification Center.

Референсы:

- `references/ferdium/src/webview/notifications.ts` — как Ferdium перехватывает `window.Notification` и превращает webview-уведомления в IPC-события;
- `references/ferdium/src/lib/Tray.ts` — жизненный цикл трея и меню;
- `references/ferdium/src/electron/windowUtils.ts` — проверка позиции окна по дисплеям;
- `references/electron-window-examples/renderer-process/windows/frameless-window.js` — официальный пример `BrowserWindow({ frame: false })`.

### Режим Б — Matrix / mautrix

1. Поднимите `mautrix-telegram` и `mautrix-whatsapp` по официальным докам (Docker или Go-бинарь):
   - `references/mautrix-telegram/README.md`;
   - `references/mautrix-whatsapp/README.md`.
2. Выполните аутентификацию бриджа, включите double puppeting, чтобы сообщения выглядели как обычные Matrix-события.
3. В main-процессе подключите `matrix-js-sdk` с access token из защищённого хранилища. Слушайте `Room.timeline`, фильтр `m.room.message`, определяйте источник по bridge-метаданным комнаты/`sender`.
4. Не кладите `MATRIX_ACCESS_TOKEN` в renderer или git. Используйте env main-процесса либо `safeStorage` (Electron) и передавайте в renderer только нормализованные сообщения.
5. `integrations.ts` уже читает `MATRIX_HOMESERVER_URL` и `MATRIX_ACCESS_TOKEN` и показывает `configured`, не раскрывая значения. После подключения SDK верните `matrix.available: true`.
6. Замените `throw` в `startMatrixNotificationSource` на запуск sync и cleanup.

### Режим Б — прямой Telegram через GramJS

1. Получите `api_id`/`api_hash` на `my.telegram.org`.
2. Создайте StringSession один раз (интерактивно, локально).
3. В **main-процессе**:

```ts
import { TelegramClient } from 'telegram'
import { StringSession } from 'telegram/sessions'
import { NewMessage } from 'telegram/events'

const client = new TelegramClient(
  new StringSession(process.env.TELEGRAM_SESSION!),
  Number(process.env.TELEGRAM_API_ID),
  process.env.TELEGRAM_API_HASH!,
  { connectionRetries: 5 }
)

await client.connect()
client.addEventHandler(async (event) => {
  const message = event.message
  const sender = await message.getSender()
  // map to IncomingMessage and send through IPC
}, new NewMessage({ incoming: true }))
```

Референс: `references/gramjs/gramjs/events/NewMessage.ts`, примеры в `references/gramjs/examples/`.

Важно: `TELEGRAM_API_HASH` и StringSession — секреты. Храните их только в main-процессе/ОС-хранилище. Не используйте `nodeIntegration` и не отправляйте session в renderer. GramJS-репозиторий архивирован, но остаётся рабочим референсом MTProto-клиента; для нового проекта оцените TDLib.

---

## Референсы

В ТЗ ссылки были указаны как `https://github.com` без пути к репозиторию. По описаниям выбраны следующие open-source проекты:

| # | Проект | URL | Локально | Зачем |
|---|---|---|---|---|
| 1 | Ferdium | https://github.com/ferdium/ferdium-app | `references/ferdium` | Electron-агрегатор мессенджеров, трей, уведомления, настройки |
| 2 | mautrix-telegram | https://github.com/mautrix/telegram | `references/mautrix-telegram` | Matrix-мост Telegram |
| 3 | mautrix-whatsapp | https://github.com/mautrix/whatsapp | `references/mautrix-whatsapp` | Matrix-мост WhatsApp |
| 4 | GramJS | https://github.com/gram-js/gramjs | `references/gramjs` | TypeScript-клиент Telegram MTProto |
| 5 | Electron API Demos | https://github.com/electron/electron-api-demos | `references/electron-window-examples` | Официальные примеры frameless-окон, трея, оконных событий |

`references/` добавлен в `.gitignore` и не попадает в основной репозиторий.

**Про git clone:** `scripts/fetch-references.mjs` сначала пытается `git clone --depth 1`. В текущем окружении Git падает на TLS (`schannel: SEC_E_NO_CREDENTIALS`), поэтому скрипт автоматически скачивает GitHub codeload-tarball той же ветки — это эквивалент shallow checkout без истории. Флаг `--depth 1` и экономия места соблюдены по смыслу; при исправленном Git скрипт выполнит именно clone.

---

## Разработка

### Скриншот для QA

В репозитории уже есть `docs/real-app.png` (реальный Electron), `docs/horoscope.png` и `docs/settings.png` (мок-мост, 2× DPI). На машине с рабочим столом можно снять реальное окно Electron без внешних инструментов:

```powershell
$env:WIDGET_SCREENSHOT = "$PWD\docs\screenshot.png"
npm run dev
```

Через 6 секунд после загрузки main-процесс сохранит PNG и завершит приложение. Работает только в dev-режиме.

### Перегенерация иконок

```bash
python scripts/generate-icons.py
```

Нужен Pillow. Готовые `build/icon.ico`, `build/icon.png`, `resources/tray.png` уже лежат в репозитории.

### CSP и безопасность

- `webPreferences.sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`;
- в restricted/VDI-сессиях лаунчеры запускают Chromium с `--no-sandbox`, иначе Electron падает до `app.whenReady()`; это осознанный компромисс для данного окружения;
- renderer общается с main только через `window.widgetApi` (preload);
- IPC-хендлеры проверяют URL, знак зодиака, угол, количество лент; `openExternal` разрешает только `http(s)`;
- CSP запрещает внешние скрипты/картинки; `unsafe-inline` для script/style оставлен из-за Vite HMR и inline-стилей Tailwind. Для жёсткого production можно вынести CSP в заголовки и убрать `unsafe-inline` из `script-src`.

---

## Ограничения и следующие шаги

- **Режимы А/Б — архитектурные заготовки, а не готовая интеграция.** Это сделано намеренно: перехват системных уведомлений требует разрешений/package identity, а Matrix/Telegram — токенов и запуска SDK. UI показывает честный fallback.
- Окно фиксированного размера (`resizable:false`); на экранах ниже ~790 px высота автоматически уменьшается.
- `transparent`/`alwaysOnTop` на Linux зависят от оконного менеджера и compositor.
- Horoscope API и RSS — внешние зависимости; при недоступности показываются кэш/резерв/частичные результаты.
- Позиция запоминается как выбранный угол, а не точные координаты после перетаскивания. Следующий шаг — сохранять `getBounds()` с debounce и проверять попадание в `screen.getAllDisplays()` (см. `windowUtils.ts` в Ferdium).
- Для production-сборки Windows подпишите установщик и проверьте загрузку `electron-builder` артефактов.

---

## Лицензия

Код скелета — MIT. Референсы сохраняют лицензии своих проектов; смотрите `LICENSE` в каждой папке `references/*`.
