import type {
  MessengerSource,
  SystemIntegrationStatus,
  SystemNotificationsSnapshot,
  WebServiceId,
  WebSessionState
} from '../../../shared/types'
import { MESSENGER_SOURCE_LABELS } from '../../../shared/defaults'

export type MessengerId = WebServiceId

export interface MessengerMeta {
  id: MessengerId
  name: string
  short: string
  accent: string
  surface: string
}

export const MESSENGER_META: MessengerMeta[] = [
  { id: 'max', name: 'MAX', short: 'MAX', accent: '#a78bfa', surface: 'rgba(167,139,250,0.16)' },
  { id: 'telegram', name: 'Telegram', short: 'Telegram', accent: '#38bdf8', surface: 'rgba(56,189,248,0.16)' },
  { id: 'vk', name: 'ВКонтакте', short: 'VK', accent: '#60a5fa', surface: 'rgba(96,165,250,0.15)' },
  { id: 'whatsapp', name: 'WhatsApp', short: 'WhatsApp', accent: '#4ade80', surface: 'rgba(74,222,128,0.14)' }
]

export interface IncomingMessage {
  id: string
  messenger: MessengerId
  sender: string
  text: string
  receivedAt: string
  unread: boolean
}

export interface MessengerFeed {
  meta: MessengerMeta
  opened: boolean
  unread: number
  messages: IncomingMessage[]
}

export interface MessengerSnapshot {
  feeds: MessengerFeed[]
  requestedSource: MessengerSource
  activeSource: MessengerSource
  sourceLabel: string
  warning: string | null
  connecting: boolean
  updatedAt: string
}

const SEEDS: Record<MessengerId, Array<{ sender: string; text: string; minutesAgo: number }>> = {
  max: [
    { sender: 'Команда MAX', text: 'Созвон перенесли на 16:30. Ссылка в закреплённом сообщении.', minutesAgo: 5 },
    { sender: 'Мария', text: 'Скинула документы по проекту, посмотри во вложении.', minutesAgo: 21 },
    { sender: 'MAX · Сервис', text: 'Новое сообщение в канале «Продукт»: обновили дорожную карту.', minutesAgo: 48 }
  ],
  telegram: [
    { sender: 'Анна', text: 'Созвон в 15:00 ещё в силе? Скинула ссылку в закреп.', minutesAgo: 4 },
    { sender: 'Проект «Аврора»', text: 'Обновили макет: посмотри, пожалуйста, блок с графиками.', minutesAgo: 18 },
    { sender: 'Pulse Bot', text: 'Напоминание: дедлайн по задачам — пятница, 18:00.', minutesAgo: 46 }
  ],
  vk: [
    { sender: 'Рабочий чат', text: 'Коллеги, кто успевает на созвон в 16:00? Прикрепил вопросы.', minutesAgo: 9 },
    { sender: 'Илья', text: 'Скинь, пожалуйста, ссылку на последнюю версию макета.', minutesAgo: 27 },
    { sender: 'Сообщество Pulse', text: 'Опубликовали новый пост — не забудьте поставить лайк.', minutesAgo: 59 }
  ],
  whatsapp: [
    { sender: 'Мама', text: 'Не забудь позвонить вечером. Всё хорошо?', minutesAgo: 7 },
    { sender: 'Работа · Design', text: 'Отправила финальные документы, проверь подпись.', minutesAgo: 32 },
    { sender: 'Доставка', text: 'Курьер будет через 20 минут. Код подъезда тот же.', minutesAgo: 55 }
  ]
}

function createMockMessages(): IncomingMessage[] {
  const now = Date.now()
  return MESSENGER_META.flatMap((meta) =>
    SEEDS[meta.id].map((seed, index) => ({
      id: `${meta.id}-${index}-${now}`,
      messenger: meta.id,
      sender: seed.sender,
      text: seed.text,
      receivedAt: new Date(now - seed.minutesAgo * 60_000).toISOString(),
      unread: true
    }))
  )
}

function sortNewestFirst(messages: IncomingMessage[]): IncomingMessage[] {
  return [...messages].sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt))
}

function mapSystemSnapshotToMessages(snapshot: SystemNotificationsSnapshot): IncomingMessage[] {
  return snapshot.items.map((item) => ({
    id: item.id,
    messenger: item.messenger,
    sender: item.sender,
    text: item.text,
    receivedAt: item.receivedAt,
    unread: true
  }))
}

/**
 * OS notifications bridge (Windows WinRT `UserNotificationListener`).
 * Starts or attaches to the main-process listener over IPC and streams
 * filtered system toast snapshots into the messenger feed.
 */
export async function startSystemNotificationSource(
  onUpdate: (messages: IncomingMessage[], status: SystemIntegrationStatus) => void
): Promise<() => void> {
  const initial = await window.widgetApi.systemNotifications.start()
  if (!initial.status.available) {
    throw new Error(initial.status.reason)
  }

  const unsubscribe = window.widgetApi.systemNotifications.onUpdate((next) => {
    onUpdate(mapSystemSnapshotToMessages(next), next.status)
  })

  onUpdate(mapSystemSnapshotToMessages(initial), initial.status)

  return () => {
    unsubscribe()
    void window.widgetApi.systemNotifications.stop().catch(() => undefined)
  }
}

/**
 * Deep-integration seam for Matrix / mautrix or GramJS.
 */
async function startMatrixNotificationSource(
  onMessage: (message: IncomingMessage) => void
): Promise<() => void> {
  const capabilities = await window.widgetApi.integrations.getNotificationCapabilities()
  if (!capabilities.matrix.available) throw new Error(capabilities.matrix.reason)
  void onMessage
  throw new Error('Matrix-адаптер ещё не подключён. См. README → «Режим Б».')
}

class NotificationService {
  private listeners = new Set<() => void>()
  private cleanup: (() => void) | null = null
  private generation = 0
  private requestedSource: MessengerSource = 'demo'
  private mockMessages = createMockMessages()
  private liveMessages: IncomingMessage[] = []
  private snapshot: MessengerSnapshot = this.buildSnapshot(
    this.mockMessages,
    'demo',
    MESSENGER_SOURCE_LABELS.demo,
    null,
    false
  )

  getSnapshot = (): MessengerSnapshot => this.snapshot

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  async connect(source: MessengerSource): Promise<void> {
    const generation = ++this.generation
    this.requestedSource = source
    this.stopAdapter()

    if (source === 'demo') {
      this.mockMessages = createMockMessages()
      this.liveMessages = []
      this.emit(
        this.buildSnapshot(
          this.mockMessages,
          'demo',
          MESSENGER_SOURCE_LABELS.demo,
          null,
          false
        )
      )
      return
    }

    if (source === 'web') {
      await this.connectWeb(generation)
      return
    }

    if (source === 'system') {
      await this.connectSystem(generation)
      return
    }

    this.emit(
      this.buildSnapshot(
        this.liveMessages,
        source,
        MESSENGER_SOURCE_LABELS[source],
        null,
        true
      )
    )

    try {
      const cleanup = await startMatrixNotificationSource((message) => this.appendMessage(message))
      if (generation !== this.generation) {
        cleanup()
        return
      }
      this.cleanup = cleanup
      this.emit(
        this.buildSnapshot(
          this.liveMessages,
          source,
          MESSENGER_SOURCE_LABELS[source],
          null,
          false
        )
      )
    } catch (error) {
      if (generation !== this.generation) return
      const reason = error instanceof Error ? error.message : 'Адаптер недоступен'
      this.liveMessages = []
      this.emit(
        this.buildSnapshot(
          this.mockMessages,
          'demo',
          'Демо — адаптер недоступен',
          reason,
          false
        )
      )
    }
  }

  private async connectSystem(generation: number): Promise<void> {
    this.emit(
      this.buildSnapshot([], 'system', MESSENGER_SOURCE_LABELS.system, null, true)
    )

    try {
      const cleanup = await startSystemNotificationSource((messages, status) => {
        if (generation !== this.generation) return
        if (!status.available) {
          this.liveMessages = []
          this.emit(
            this.buildSnapshot(
              this.mockMessages,
              'demo',
              'Демо — нет доступа ОС',
              status.reason,
              false
            )
          )
          return
        }

        this.liveMessages = sortNewestFirst(messages).slice(0, 100)
        const opened: Record<MessengerId, boolean> = {
          max: true,
          telegram: true,
          vk: true,
          whatsapp: true
        }
        this.emit(
          this.buildSnapshot(
            this.liveMessages,
            'system',
            MESSENGER_SOURCE_LABELS.system,
            null,
            false,
            undefined,
            opened
          )
        )
      })

      if (generation !== this.generation) {
        cleanup()
        return
      }
      this.cleanup = cleanup
    } catch (error) {
      if (generation !== this.generation) return
      const reason =
        error instanceof Error ? error.message : 'Не удалось подключить уведомления Windows'
      this.liveMessages = []
      this.emit(
        this.buildSnapshot(
          this.mockMessages,
          'demo',
          'Демо — нет доступа ОС',
          reason,
          false
        )
      )
    }
  }

  private async connectWeb(generation: number): Promise<void> {
    this.emit(
      this.buildSnapshot([], 'web', MESSENGER_SOURCE_LABELS.web, null, true)
    )

    try {
      const states = await window.widgetApi.webSessions.list()
      if (generation !== this.generation) return

      this.cleanup = window.widgetApi.webSessions.onUpdate((next) => {
        if (generation === this.generation) this.applyWebStates(next)
      })
      this.applyWebStates(states)
    } catch (error) {
      if (generation !== this.generation) return
      const reason = error instanceof Error ? error.message : 'Web-сессии недоступны'
      this.liveMessages = []
      this.emit(
        this.buildSnapshot(
          this.mockMessages,
          'demo',
          'Демо — web-сессии недоступны',
          reason,
          false
        )
      )
    }
  }

  private applyWebStates(states: WebSessionState[]): void {
    const messages: IncomingMessage[] = []
    const unread: Partial<Record<MessengerId, number>> = {}
    const opened: Partial<Record<MessengerId, boolean>> = {}

    for (const state of states) {
      unread[state.id] = state.unread
      opened[state.id] = state.opened
      state.messages.forEach((message, index) => {
        messages.push({
          id: message.id,
          messenger: state.id,
          sender: message.title || state.name,
          text: message.body || message.title,
          receivedAt: message.receivedAt,
          unread: state.unread > 0 && index < state.unread
        })
      })
    }

    this.liveMessages = sortNewestFirst(messages).slice(0, 100)
    this.emit(
      this.buildSnapshot(
        this.liveMessages,
        'web',
        MESSENGER_SOURCE_LABELS.web,
        null,
        false,
        unread,
        opened
      )
    )
  }

  disconnect(): void {
    this.generation += 1
    this.stopAdapter()
  }

  reconnect(): void {
    void this.connect(this.requestedSource)
  }

  clear(id: MessengerId): void {
    if (this.snapshot.activeSource === 'web') {
      void window.widgetApi.webSessions.clear(id).catch(() => undefined)
      return
    }
    if (this.snapshot.activeSource === 'system') {
      void window.widgetApi.systemNotifications.clear(id).catch(() => undefined)
      return
    }
    if (this.snapshot.activeSource === 'demo') {
      this.mockMessages = this.mockMessages.filter((message) => message.messenger !== id)
      this.emit(
        this.buildSnapshot(
          this.mockMessages,
          'demo',
          this.snapshot.sourceLabel,
          this.snapshot.warning,
          false
        )
      )
      return
    }
    this.liveMessages = this.liveMessages.filter((message) => message.messenger !== id)
    this.emit(
      this.buildSnapshot(
        this.liveMessages,
        this.snapshot.activeSource,
        this.snapshot.sourceLabel,
        this.snapshot.warning,
        false
      )
    )
  }

  private appendMessage(message: IncomingMessage): void {
    this.liveMessages = sortNewestFirst([message, ...this.liveMessages]).slice(0, 30)
    this.emit(
      this.buildSnapshot(
        this.liveMessages,
        this.requestedSource,
        MESSENGER_SOURCE_LABELS[this.requestedSource],
        null,
        false
      )
    )
  }

  private stopAdapter(): void {
    this.cleanup?.()
    this.cleanup = null
  }

  private buildSnapshot(
    messages: IncomingMessage[],
    activeSource: MessengerSource,
    sourceLabel: string,
    warning: string | null,
    connecting: boolean,
    unreadOverride?: Partial<Record<MessengerId, number>>,
    openedOverride?: Partial<Record<MessengerId, boolean>>
  ): MessengerSnapshot {
    const feeds = MESSENGER_META.map((meta) => {
      const feedMessages = sortNewestFirst(
        messages.filter((message) => message.messenger === meta.id)
      ).slice(0, 20)
      return {
        meta,
        opened: openedOverride?.[meta.id] ?? false,
        messages: feedMessages,
        unread:
          unreadOverride?.[meta.id] ??
          feedMessages.filter((message) => message.unread).length
      }
    })

    return {
      feeds,
      requestedSource: this.requestedSource,
      activeSource,
      sourceLabel,
      warning,
      connecting,
      updatedAt: new Date().toISOString()
    }
  }

  private emit(snapshot: MessengerSnapshot): void {
    this.snapshot = snapshot
    this.listeners.forEach((listener) => listener())
  }
}

export const notificationService = new NotificationService()
