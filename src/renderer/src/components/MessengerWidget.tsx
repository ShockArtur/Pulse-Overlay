import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, JSX } from 'react'
import {
  AlertTriangle,
  AtSign,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  LayoutGrid,
  LayoutList,
  MessageCircle,
  MessageSquare,
  MessagesSquare,
  Send,
  SlidersHorizontal
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { MESSENGER_META } from '../services/notificationService'
import type { MessengerId } from '../services/notificationService'
import { useDetachedCapacity } from '../hooks/useDetachedCapacity'
import { useMessengerFeed } from '../hooks/useMessengerFeed'
import type { MessengerSource, MessengerView, WebServiceId } from '../../../shared/types'
import { formatRelative, formatTime } from '../utils/format'
import { SectionHeader } from './SectionHeader'

const ICONS: Record<MessengerId, LucideIcon> = {
  max: MessageSquare,
  telegram: Send,
  vk: AtSign,
  whatsapp: MessageCircle
}

function initials(value: string): string {
  const clean = value.replace(/[#@]/g, '').trim()
  return clean.slice(0, 2).toUpperCase() || '··'
}

function SkeletonRow(): JSX.Element {
  return (
    <div className="flex animate-pulse gap-2.5 px-2 py-1.5">
      <div className="size-7 rounded-full bg-white/[0.07]" />
      <div className="flex-1 space-y-2 py-0.5">
        <div className="h-2 w-1/3 rounded bg-white/[0.07]" />
        <div className="h-2 w-5/6 rounded bg-white/[0.05]" />
      </div>
    </div>
  )
}

interface MessengerWidgetProps {
  source: MessengerSource
  view?: MessengerView
  limit?: number
  hiddenMessengers?: WebServiceId[]
  dndActive?: boolean
  onToggleView?: () => void
  onToggleMessenger?: (id: WebServiceId) => void
  onShowAllMessengers?: () => void
  onOpenSettings: () => void
  detached?: boolean
  onDetach?: () => void
  onAttach?: () => void
  onHide?: () => void
}

const TAB_COLLAPSE_KEY = 'pulse:messenger-tabs-collapsed'
const META_BY_ID = Object.fromEntries(MESSENGER_META.map((item) => [item.id, item])) as Record<
  MessengerId,
  (typeof MESSENGER_META)[number]
>

export function MessengerWidget({
  source,
  view = 'tabs',
  limit = 5,
  hiddenMessengers = [],
  dndActive = false,
  onToggleView,
  onToggleMessenger,
  onShowAllMessengers,
  onOpenSettings,
  detached = false,
  onDetach,
  onAttach,
  onHide
}: MessengerWidgetProps): JSX.Element {
  const { snapshot, retry } = useMessengerFeed(source)
  const [active, setActive] = useState<MessengerId>('max')
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(() => new Set())
  const [readIds, setReadIds] = useState<Set<string>>(() => new Set())
  const [filterOpen, setFilterOpen] = useState(false)
  const seenIdsRef = useRef<Set<string> | null>(null)
  const flashTimersRef = useRef<Set<number>>(new Set())

  useEffect(() => {
    return () => {
      for (const timer of flashTimersRef.current) window.clearTimeout(timer)
      flashTimersRef.current.clear()
    }
  }, [])
  const [tabsCollapsed, setTabsCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(TAB_COLLAPSE_KEY) === '1'
    } catch {
      return false
    }
  })
  const visibleFeeds = snapshot.feeds.filter(
    (feed) => !hiddenMessengers.includes(feed.meta.id as WebServiceId)
  )
  const activeFeed = visibleFeeds.find((feed) => feed.meta.id === active) ?? visibleFeeds[0]

  useEffect(() => {
    if (visibleFeeds.length > 0 && !visibleFeeds.some((feed) => feed.meta.id === active)) {
      setActive(visibleFeeds[0].meta.id)
    }
  }, [active, visibleFeeds])

  useEffect(() => {
    try {
      localStorage.setItem(TAB_COLLAPSE_KEY, tabsCollapsed ? '1' : '0')
    } catch {
      // Ignore storage policy errors.
    }
  }, [tabsCollapsed])

  useEffect(() => {
    if (snapshot.connecting) return
    const currentIds = new Set<string>()
    for (const feed of snapshot.feeds) {
      for (const message of feed.messages) {
        currentIds.add(message.id)
      }
    }
    if (seenIdsRef.current === null) {
      seenIdsRef.current = currentIds
      return
    }
    if (snapshot.activeSource === 'demo' || dndActive) {
      seenIdsRef.current = currentIds
      return
    }
    const added: string[] = []
    for (const id of currentIds) {
      if (!seenIdsRef.current.has(id)) added.push(id)
    }
    seenIdsRef.current = currentIds
    if (added.length === 0) return

    setHighlightedIds((prev) => {
      const next = new Set(prev)
      for (const id of added) next.add(id)
      return next
    })

    const timer = window.setTimeout(() => {
      flashTimersRef.current.delete(timer)
      setHighlightedIds((prev) => {
        const next = new Set(prev)
        for (const id of added) next.delete(id)
        return next
      })
    }, 1700)
    flashTimersRef.current.add(timer)
  }, [dndActive, snapshot])

  const renderFilterBar = (): JSX.Element | null => {
    if (!filterOpen || !onToggleMessenger) return null
    return (
      <div className="mt-2 flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.06] bg-black/25 p-1.5">
        {MESSENGER_META.map((meta) => {
          const id = meta.id as WebServiceId
          const visible = !hiddenMessengers.includes(id)
          const Icon = ICONS[meta.id]
          return (
            <button
              key={id}
              type="button"
              onClick={() => onToggleMessenger(id)}
              aria-pressed={visible}
              title={visible ? `Скрыть ${meta.name}` : `Показать ${meta.name}`}
              className={`flex min-w-0 flex-1 items-center justify-center gap-1 rounded-lg border px-1.5 py-1 text-[9px] font-medium transition ${
                visible
                  ? 'border-white/15 bg-white/[0.07] text-slate-100'
                  : 'border-white/[0.04] bg-transparent text-slate-500 opacity-60 hover:opacity-90'
              }`}
            >
              <Icon size={10} style={{ color: visible ? meta.accent : undefined }} />
              <span className="truncate">{meta.short}</span>
            </button>
          )
        })}
        {hiddenMessengers.length > 0 && onShowAllMessengers ? (
          <button
            type="button"
            onClick={onShowAllMessengers}
            className="shrink-0 rounded-lg border border-cyan-300/20 bg-cyan-300/[0.08] px-2 py-1 text-[8.5px] font-medium text-cyan-200 transition hover:bg-cyan-300/15"
            title="Показать все мессенджеры"
          >
            Все
          </button>
        ) : null}
      </div>
    )
  }

  const filterToggleButton = onToggleMessenger ? (
    <button
      type="button"
      onClick={() => setFilterOpen((value) => !value)}
      className={`relative flex size-6 items-center justify-center rounded-md transition ${
        filterOpen || hiddenMessengers.length > 0
          ? 'bg-cyan-300/10 text-cyan-200 hover:bg-cyan-300/20'
          : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-200'
      }`}
      title={
        hiddenMessengers.length > 0
          ? `Фильтр мессенджеров (скрыто: ${hiddenMessengers.length})`
          : 'Фильтр мессенджеров'
      }
      aria-label="Фильтр мессенджеров"
      aria-expanded={filterOpen}
    >
      <SlidersHorizontal size={12} />
      {hiddenMessengers.length > 0 ? (
        <span className="absolute right-1 top-1 size-1 rounded-full bg-cyan-300" />
      ) : null}
    </button>
  ) : null

  if (!activeFeed) {
    return (
      <section className="glass-card animate-rise-in px-3 pb-2 pt-2.5">
        <SectionHeader
          icon={<MessagesSquare size={14} />}
          title="Мессенджеры"
          extraAction={filterToggleButton}
          onRefresh={retry}
          refreshing={snapshot.connecting}
          refreshTitle="Переподключить источник"
          detached={detached}
          onDetach={onDetach}
          onAttach={onAttach}
          onHide={detached ? undefined : onHide}
          hideTitle="Скрыть блок «Мессенджеры»"
        />
        {renderFilterBar()}
        <div className="flex min-h-[148px] flex-col items-center justify-center px-4 text-center">
          <p className="text-[11px] font-medium text-slate-300">Все мессенджеры скрыты</p>
          <p className="mt-1 max-w-[260px] text-[9.5px] leading-relaxed text-slate-500">
            Включите нужные мессенджеры фильтром выше или в настройках — сессии и уведомления продолжат работать.
          </p>
          <div className="mt-2 flex items-center gap-1.5">
            {onShowAllMessengers ? (
              <button
                type="button"
                onClick={onShowAllMessengers}
                className="rounded-lg border border-cyan-300/25 bg-cyan-300/15 px-2.5 py-1 text-[9px] font-medium text-cyan-100 transition hover:bg-cyan-300/25"
              >
                Показать все
              </button>
            ) : null}
            <button
              type="button"
              onClick={onOpenSettings}
              className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[9px] font-medium text-slate-300 transition hover:bg-white/[0.08]"
            >
              Настройки
            </button>
          </div>
        </div>
      </section>
    )
  }

  const isFeed = view === 'feed'
  const isFallback = snapshot.activeSource === 'demo' && snapshot.requestedSource !== 'demo'
  const isWeb = snapshot.activeSource === 'web'
  const isSystem = snapshot.activeSource === 'system'
  const openedWebCount = snapshot.feeds.filter((feed) => feed.opened).length
  const headerOffset = isFeed || tabsCollapsed ? 105 : 158
  const tabMessageLimit = useDetachedCapacity(detached, headerOffset, 52, limit, 20)
  const feedMessageLimit = useDetachedCapacity(detached, headerOffset, 52, limit, 30)
  const tabMessages = activeFeed.messages.slice(0, tabMessageLimit)
  const unifiedMessages = visibleFeeds
    .flatMap((feed) => feed.messages)
    .sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt))
    .slice(0, feedMessageLimit)
  const totalUnread = visibleFeeds.reduce((sum, feed) => sum + feed.unread, 0)
  const showSkeleton =
    snapshot.connecting &&
    (isFeed ? unifiedMessages.length === 0 : activeFeed.messages.length === 0)
  const noWebSessions =
    isWeb &&
    !snapshot.connecting &&
    openedWebCount === 0 &&
    visibleFeeds.every((feed) => feed.messages.length === 0)
  const emptyActiveWeb =
    !isFeed && isWeb && !snapshot.connecting && !noWebSessions && activeFeed.messages.length === 0
  const emptyFeedWeb =
    isFeed && isWeb && !snapshot.connecting && !noWebSessions && unifiedMessages.length === 0
  const emptyActiveSystem =
    !isFeed && isSystem && !snapshot.connecting && activeFeed.messages.length === 0
  const emptyFeedSystem =
    isFeed && isSystem && !snapshot.connecting && unifiedMessages.length === 0

  const markMessageRead = (id: string): void => {
    setReadIds((prev) => {
      if (prev.has(id)) return prev
      const next = new Set(prev)
      next.add(id)
      return next
    })
  }

  const openWebClient = (id: WebServiceId): void => {
    void window.widgetApi.webSessions.open(id).catch((error) => {
      console.warn('Failed to open web session:', error)
    })
  }

  return (
    <section className="glass-card animate-rise-in px-3 pb-1.5 pt-2.5">
      <SectionHeader
        icon={<MessagesSquare size={14} />}
        title="Мессенджеры"
        meta={
          <div className="flex min-w-0 items-center gap-1.5">
            {tabsCollapsed ? (
              <span className="truncate text-[9px] text-slate-500">{activeFeed.meta.name}</span>
            ) : null}
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-medium ${
                isFallback || snapshot.warning
                  ? 'border-amber-300/20 bg-amber-300/10 text-amber-200/90'
                  : 'border-emerald-300/15 bg-emerald-300/[0.07] text-emerald-200/80'
              }`}
              title={snapshot.warning ?? snapshot.sourceLabel}
            >
              <span
                className={`size-1 rounded-full ${
                  isFallback || snapshot.warning ? 'bg-amber-300' : 'bg-emerald-300'
                }`}
              />
              <span className="max-w-[100px] truncate">{snapshot.sourceLabel}</span>
            </span>
          </div>
        }
        extraAction={
          <>
            {filterToggleButton}
            {onToggleView ? (
              <button
                type="button"
                onClick={onToggleView}
                className="flex size-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-white/[0.06] hover:text-cyan-200"
                title={isFeed ? 'Переключить на вкладки' : 'Переключить на единую ленту'}
                aria-label={isFeed ? 'Переключить на вкладки' : 'Переключить на единую ленту'}
              >
                {isFeed ? <LayoutGrid size={12} /> : <LayoutList size={12} />}
              </button>
            ) : null}
            {!isFeed ? (
              <button
                type="button"
                onClick={() => setTabsCollapsed((value) => !value)}
                className="flex size-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-white/[0.06] hover:text-slate-200"
                title={tabsCollapsed ? 'Показать вкладки' : 'Скрыть вкладки'}
                aria-label={tabsCollapsed ? 'Показать вкладки' : 'Скрыть вкладки'}
                aria-expanded={!tabsCollapsed}
              >
                {tabsCollapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
              </button>
            ) : null}
          </>
        }
        onRefresh={retry}
        refreshing={snapshot.connecting}
        refreshTitle="Переподключить источник"
        detached={detached}
        onDetach={onDetach}
        onAttach={onAttach}
        onHide={detached ? undefined : onHide}
        hideTitle="Скрыть блок «Мессенджеры»"
      />

      {renderFilterBar()}

      {!isFeed && !tabsCollapsed ? (
        <div
          role="tablist"
          aria-label="Мессенджеры"
          className="mt-2 flex gap-1 rounded-xl border border-white/[0.06] bg-black/20 p-1"
        >
          {visibleFeeds.map((feed) => {
            const Icon = ICONS[feed.meta.id]
            const selected = feed.meta.id === active
            return (
              <button
                key={feed.meta.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActive(feed.meta.id)}
                className={`group relative flex min-w-0 flex-1 flex-col items-center gap-1 rounded-lg px-1.5 py-1 text-[9px] font-medium transition-all duration-200 ${
                  selected ? 'text-white' : 'text-slate-500 hover:text-slate-300'
                }`}
                style={
                  selected
                    ? ({
                        backgroundColor: feed.meta.surface,
                        boxShadow: `inset 0 0 0 1px ${feed.meta.accent}25`
                      } satisfies CSSProperties)
                    : undefined
                }
              >
                <Icon size={12} style={{ color: selected ? feed.meta.accent : undefined }} />
                <span className="max-w-full truncate">{feed.meta.short}</span>
                {feed.unread > 0 ? (
                  <span
                    className="absolute right-1.5 top-1 min-w-3 rounded-full px-1 text-center text-[8px] font-semibold leading-3 text-slate-900"
                    style={{ backgroundColor: feed.meta.accent }}
                  >
                    {feed.unread}
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
      ) : null}

      <div className={isFeed || tabsCollapsed ? 'mt-2' : 'mt-0.5'}>
        {showSkeleton ? (
          <div className="min-h-[112px]">
            <SkeletonRow />
            <SkeletonRow />
            <SkeletonRow />
          </div>
        ) : noWebSessions ? (
          <div className="flex min-h-[148px] flex-col items-center justify-center px-4 text-center">
            <p className="text-[11.5px] font-medium text-slate-200">Web-сессии не подключены</p>
            <p className="mt-1 max-w-[260px] text-[10px] leading-relaxed text-slate-400">
              Войдите в MAX, Telegram, VK или WhatsApp. Сообщения появятся после уведомлений.
            </p>
            <button
              type="button"
              onClick={onOpenSettings}
              className="mt-2.5 rounded-lg border border-cyan-300/20 bg-cyan-300/[0.08] px-3 py-1 text-[10px] font-medium text-cyan-100 transition hover:bg-cyan-300/[0.14]"
            >
              Подключить аккаунты
            </button>
          </div>
        ) : emptyFeedWeb ? (
          <div className="flex min-h-[148px] flex-col items-center justify-center px-4 text-center">
            <p className="text-[11.5px] font-medium text-slate-200">Новых сообщений нет</p>
            <p className="mt-1 max-w-[260px] text-[10px] leading-relaxed text-slate-400">
              Подключено сессий: {openedWebCount}. Все входящие уведомления появятся здесь в одной ленте.
            </p>
            <button
              type="button"
              onClick={onOpenSettings}
              className="mt-2.5 rounded-lg border border-cyan-300/20 bg-cyan-300/[0.08] px-3 py-1 text-[10px] font-medium text-cyan-100 transition hover:bg-cyan-300/[0.14]"
            >
              Настроить сессии
            </button>
          </div>
        ) : emptyActiveWeb ? (
          <div className="flex min-h-[148px] flex-col items-center justify-center px-4 text-center">
            <p className="text-[11.5px] font-medium text-slate-200">
              {activeFeed.opened
                ? `${activeFeed.meta.name} подключён`
                : `${activeFeed.meta.name} не подключён`}
            </p>
            <p className="mt-1 max-w-[260px] text-[10px] leading-relaxed text-slate-400">
              {activeFeed.opened
                ? 'Сессия работает в фоне — новые уведомления появятся здесь.'
                : 'Откройте окно входа, чтобы получать уведомления из этого мессенджера.'}
            </p>
            <button
              type="button"
              onClick={() => openWebClient(activeFeed.meta.id as WebServiceId)}
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-cyan-300/20 bg-cyan-300/[0.08] px-3 py-1 text-[10px] font-medium text-cyan-100 transition hover:bg-cyan-300/[0.14]"
            >
              <ExternalLink size={11} />
              {activeFeed.opened ? `Открыть ${activeFeed.meta.name}` : `Войти в ${activeFeed.meta.name}`}
            </button>
          </div>
        ) : emptyFeedSystem || emptyActiveSystem ? (
          <div className="flex min-h-[148px] flex-col items-center justify-center px-4 text-center">
            <p className="text-[11.5px] font-medium text-slate-200">
              {isFeed
                ? 'Слушатель уведомлений Windows активен'
                : `Нет новых уведомлений ${activeFeed.meta.name}`}
            </p>
            <p className="mt-1 max-w-[260px] text-[10px] leading-relaxed text-slate-400">
              Toast-уведомления Windows (Telegram, WhatsApp, VK, MAX и браузеры) появятся здесь сразу после получения.
            </p>
            <button
              type="button"
              onClick={onOpenSettings}
              className="mt-2.5 rounded-lg border border-cyan-300/20 bg-cyan-300/[0.08] px-3 py-1 text-[10px] font-medium text-cyan-100 transition hover:bg-cyan-300/[0.14]"
            >
              Настроить фильтр ОС
            </button>
          </div>
        ) : isFeed ? (
          unifiedMessages.map((message) => {
            const isHighlighted = highlightedIds.has(message.id)
            const msgMeta = META_BY_ID[message.messenger]
            const MsgIcon = ICONS[message.messenger]
            return (
              <article
                key={message.id}
                onClick={() => {
                  markMessageRead(message.id)
                  if (isWeb) openWebClient(message.messenger as WebServiceId)
                }}
                title={isWeb ? `Открыть ${msgMeta.name}` : undefined}
                className={`group flex cursor-pointer gap-2.5 rounded-xl border px-2 py-1 transition duration-200 ${
                  isHighlighted
                    ? 'animate-alert-blink border-rose-300/45 bg-rose-400/20 text-rose-50'
                    : 'border-transparent hover:bg-white/[0.035]'
                }`}
              >
                <div
                  className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-xl border"
                  style={{
                    borderColor: `${msgMeta.accent}35`,
                    backgroundColor: msgMeta.surface,
                    color: msgMeta.accent
                  }}
                >
                  <MsgIcon size={13} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <p className="truncate text-[11px] font-semibold text-slate-200">
                        {message.sender}
                      </p>
                      <span
                        className="shrink-0 rounded px-1 py-px text-[8px] font-semibold uppercase tracking-wide"
                        style={{
                          backgroundColor: msgMeta.surface,
                          color: msgMeta.accent
                        }}
                      >
                        {msgMeta.short}
                      </span>
                    </div>
                    <time className="shrink-0 text-[10px] tabular-nums text-slate-400">
                      {formatTime(message.receivedAt)}
                    </time>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-[1.35] text-slate-300">
                    {message.text}
                  </p>
                </div>
                {message.unread && !readIds.has(message.id) ? (
                  <span
                    className="mt-1.5 size-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: msgMeta.accent }}
                    aria-label="Непрочитанное"
                  />
                ) : null}
              </article>
            )
          })
        ) : (
          tabMessages.map((message) => {
            const isHighlighted = highlightedIds.has(message.id)
            return (
            <article
              key={message.id}
              onClick={() => {
                markMessageRead(message.id)
                if (isWeb) openWebClient(activeFeed.meta.id as WebServiceId)
              }}
              title={isWeb ? `Открыть ${activeFeed.meta.name}` : undefined}
              className={`group flex cursor-pointer gap-2.5 rounded-xl border px-2 py-1 transition duration-200 ${
                isHighlighted
                  ? 'animate-alert-blink border-rose-300/45 bg-rose-400/20 text-rose-50'
                  : 'border-transparent hover:bg-white/[0.035]'
              }`}
            >
              <div
                className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border text-[10px] font-semibold"
                style={{
                  borderColor: `${activeFeed.meta.accent}30`,
                  backgroundColor: activeFeed.meta.surface,
                  color: activeFeed.meta.accent
                }}
              >
                {initials(message.sender)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="truncate text-[11px] font-semibold text-slate-200">
                    {message.sender}
                  </p>
                  <time className="shrink-0 text-[10px] tabular-nums text-slate-400">
                    {formatTime(message.receivedAt)}
                  </time>
                </div>
                <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-[1.35] text-slate-300">
                  {message.text}
                </p>
              </div>
              {message.unread && !readIds.has(message.id) ? (
                <span
                  className="mt-1.5 size-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: activeFeed.meta.accent }}
                  aria-label="Непрочитанное"
                />
              ) : null}
            </article>
            )
          })
        )}
      </div>

      <div className="mt-0.5 flex items-center justify-between border-t border-white/[0.06] px-1 pt-1.5 text-[10px] text-slate-400">
        <span className="truncate pr-2">
          {noWebSessions
            ? '0 активных сессий'
            : isSystem
              ? totalUnread > 0
                ? `${totalUnread} уведомлений ОС`
                : 'слушатель ОС активен'
              : isFeed
              ? totalUnread > 0
                ? `${totalUnread} непрочитанных · ${visibleFeeds
                    .filter((f) => f.unread > 0)
                    .map((f) => `${f.meta.short} ${f.unread}`)
                    .join(' · ')}`
                : unifiedMessages.length > 0
                  ? `${unifiedMessages.length} сообщений`
                  : `активно сессий: ${openedWebCount}`
              : activeFeed.unread > 0
                ? `${activeFeed.unread} непрочитанных`
                : activeFeed.messages.length > 0
                  ? `${activeFeed.messages.length} сообщений`
                  : activeFeed.opened
                    ? 'сессия активна'
                    : 'не подключена'}
        </span>
        <span className="shrink-0">{formatRelative(snapshot.updatedAt)}</span>
      </div>

      {snapshot.warning ? (
        <div
          className="mt-1.5 rounded-lg border border-amber-300/15 bg-amber-300/[0.06] px-2 py-1.5 text-[9px] leading-snug text-amber-200/80"
          title={snapshot.warning}
        >
          <div className="flex items-start gap-1.5">
            <AlertTriangle size={10} className="mt-0.5 shrink-0" />
            <span className="line-clamp-2">{snapshot.warning}</span>
          </div>
          {snapshot.requestedSource === 'system' ? (
            <div className="mt-1.5 flex items-center gap-2 pl-4">
              <button
                type="button"
                onClick={() => {
                  void window.widgetApi.integrations.openSystemNotificationSettings()
                }}
                className="font-medium text-amber-100 underline decoration-amber-200/40 underline-offset-2 hover:text-white"
              >
                Параметры Windows
              </button>
              <span className="text-amber-200/40">·</span>
              <button
                type="button"
                onClick={retry}
                className="font-medium text-cyan-200 underline decoration-cyan-200/40 underline-offset-2 hover:text-cyan-100"
              >
                Проверить снова
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
