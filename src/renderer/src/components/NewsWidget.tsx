import { useEffect, useRef, useState } from 'react'
import type { JSX, MouseEvent } from 'react'
import { ExternalLink, Newspaper, Trash2, TriangleAlert } from 'lucide-react'
import type { NewsPriority } from '../../../shared/types'
import { useNews } from '../hooks/useNews'
import { formatRefreshInterval, formatRelative } from '../utils/format'
import { SectionHeader } from './SectionHeader'

const DETACHED_NEWS_LIMIT = 100

function SkeletonItem(): JSX.Element {
  return (
    <div className="animate-pulse space-y-1 py-1.5">
      <div className="h-2.5 w-11/12 rounded bg-white/[0.07]" />
      <div className="h-2 w-2/3 rounded bg-white/[0.045]" />
    </div>
  )
}

interface NewsWidgetProps {
  feeds: string[]
  groups?: import('../../../shared/types').NewsGroup[]
  activeGroupId?: string | null
  onSelectGroup?: (groupId: string | null) => void
  limit: number
  refreshSec: number
  priorities?: Record<string, NewsPriority>
  dndActive?: boolean
  detached?: boolean
  onDetach?: () => void
  onAttach?: () => void
  onHide?: () => void
}

export function NewsWidget({
  feeds,
  groups = [],
  activeGroupId = null,
  onSelectGroup,
  limit,
  refreshSec,
  priorities,
  dndActive = false,
  detached = false,
  onDetach,
  onAttach,
  onHide
}: NewsWidgetProps): JSX.Element {
  const selectedGroup = activeGroupId ? groups.find((group) => group.id === activeGroupId) ?? null : null
  const activeFeeds = selectedGroup && selectedGroup.feeds.length > 0 ? selectedGroup.feeds : feeds
  const fetchLimit = detached ? DETACHED_NEWS_LIMIT : limit
  const { items, totalCount, loading, refreshing, error, fetchedAt, cleared, refresh, clear, restore } =
    useNews(activeFeeds, fetchLimit, refreshSec, priorities)
  const visibleItems = detached ? items.slice(0, DETACHED_NEWS_LIMIT) : items.slice(0, limit)
  const extraCount = Math.max(0, totalCount - visibleItems.length)
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(() => new Set())
  const seenIdsRef = useRef<Set<string> | null>(null)

  useEffect(() => {
    if (loading || items.length === 0) return
    const currentIds = new Set(items.map((item) => item.id))
    if (seenIdsRef.current === null || dndActive) {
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
      setHighlightedIds((prev) => {
        const next = new Set(prev)
        for (const id of added) next.delete(id)
        return next
      })
    }, 1700)

    return () => {
      window.clearTimeout(timer)
    }
  }, [dndActive, items, loading])

  const openLink = (event: MouseEvent<HTMLAnchorElement>, url: string): void => {
    event.preventDefault()
    void window.widgetApi.app.openExternal(url).catch((openError) => {
      console.warn('openExternal failed', openError)
    })
  }

  return (
    <section className="glass-card animate-rise-in px-3 pb-1.5 pt-2.5 [animation-delay:40ms]">
      <SectionHeader
        icon={<Newspaper size={14} />}
        title="Новости"
        meta={
          fetchedAt ? (
            <span className="truncate text-[10px] text-slate-400">
              обновлено {formatRelative(fetchedAt)}
            </span>
          ) : (
            <span className="text-[10px] text-slate-400">
              каждые {formatRefreshInterval(refreshSec)}
            </span>
          )
        }
        onRefresh={refresh}
        refreshing={refreshing || loading}
        refreshTitle="Обновить новости"
        extraAction={
          items.length > 0 ? (
            <button
              type="button"
              onClick={clear}
              className="flex size-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-white/[0.06] hover:text-rose-200"
              title="Очистить ленту новостей"
              aria-label="Очистить ленту новостей"
            >
              <Trash2 size={12} />
            </button>
          ) : null
        }
        detached={detached}
        onDetach={onDetach}
        onAttach={onAttach}
        onHide={detached ? undefined : onHide}
        hideTitle="Скрыть блок «Новости»"
      />

      {groups.length > 0 && onSelectGroup ? (
        <div className="no-drag mt-2 flex items-center gap-1 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => onSelectGroup(null)}
            className={`shrink-0 rounded-md border px-2 py-0.5 text-[9.5px] font-medium transition ${
              selectedGroup === null
                ? 'border-cyan-300/35 bg-cyan-300/15 text-cyan-100'
                : 'border-white/[0.07] bg-white/[0.025] text-slate-400 hover:bg-white/[0.06] hover:text-slate-200'
            }`}
          >
            Все
          </button>
          {groups.map((group) => {
            const active = selectedGroup?.id === group.id
            return (
              <button
                key={group.id}
                type="button"
                onClick={() => onSelectGroup(group.id)}
                className={`shrink-0 rounded-md border px-2 py-0.5 text-[9.5px] font-medium transition ${
                  active
                    ? 'border-cyan-300/35 bg-cyan-300/15 text-cyan-100'
                    : 'border-white/[0.07] bg-white/[0.025] text-slate-400 hover:bg-white/[0.06] hover:text-slate-200'
                }`}
              >
                {group.name}
              </button>
            )
          })}
        </div>
      ) : null}

      {loading && items.length === 0 ? (
        <div className="mt-1 divide-y divide-white/[0.05]">
          <SkeletonItem />
          <SkeletonItem />
          <SkeletonItem />
          <SkeletonItem />
        </div>
      ) : items.length === 0 ? (
        cleared && !error ? (
          <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-[10px] text-slate-400">
            <div className="min-w-0">
              <p className="font-medium text-slate-300">Лента очищена</p>
              <p className="mt-0.5 text-[9.5px] text-slate-500">
                Новые публикации появятся автоматически
              </p>
            </div>
            <button
              type="button"
              onClick={restore}
              className="shrink-0 rounded-md border border-cyan-300/20 bg-cyan-300/[0.08] px-2 py-1 text-[9.5px] font-medium text-cyan-100 transition hover:bg-cyan-300/[0.14]"
            >
              Показать все
            </button>
          </div>
        ) : (
          <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-300/15 bg-amber-300/[0.055] px-2.5 py-2 text-[10px] leading-snug text-amber-100/75">
            <TriangleAlert size={12} className="mt-0.5 shrink-0" />
            <div className="min-w-0">
              <p>{error ?? 'Не удалось получить ни одной ленты.'}</p>
              <p className="mt-1 text-[9px] text-amber-100/60">
                Если RSS сайта недоступен, попробуйте подключить его Telegram-канал (https://t.me/…).
              </p>
              <button
                type="button"
                onClick={refresh}
                className="mt-1 text-[10px] font-medium text-amber-200 underline decoration-amber-200/30 underline-offset-2 hover:decoration-amber-200"
              >
                Попробовать снова
              </button>
            </div>
          </div>
        )
      ) : (
        <div className="mt-0.5 divide-y divide-white/[0.055]">
          {visibleItems.map((item, index) => {
            const isHighlighted = highlightedIds.has(item.id)
            return (
            <a
              key={item.id}
              href={item.link}
              onClick={(event) => openLink(event, item.link)}
              className={`group flex items-start gap-2 rounded-lg border px-1.5 py-1 outline-none transition duration-200 ${
                isHighlighted
                  ? 'animate-alert-blink border-rose-300/45 bg-rose-400/20'
                  : 'border-transparent'
              }`}
              title={item.title}
            >
              <span className="mt-0.5 w-3.5 shrink-0 font-mono text-[10px] tabular-nums text-slate-500">
                {String(index + 1).padStart(2, '0')}
              </span>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-1 text-[11px] font-medium leading-[1.4] text-slate-200 transition group-hover:text-white">
                  {item.title}
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 text-[9.5px] text-slate-400">
                  <span className="max-w-[150px] truncate">{item.source}</span>
                  <span className="size-0.5 rounded-full bg-slate-500" />
                  <span>{formatRelative(item.publishedAt)}</span>
                </p>
              </div>
              <ExternalLink
                size={11}
                className="mt-0.5 shrink-0 text-slate-500 transition group-hover:text-cyan-300"
              />
            </a>
            )
          })}
        </div>
      )}

      {visibleItems.length > 0 && extraCount > 0 ? (
        <div className="mt-1 flex items-center justify-between border-t border-white/[0.055] px-1 pt-1.5 text-[9.5px] text-slate-400">
          {!detached && onDetach ? (
            <button
              type="button"
              onClick={onDetach}
              className="text-left text-cyan-300/85 transition hover:text-cyan-200 hover:underline"
              title="Открыть все новости в отдельном окне"
            >
              Открыть все (+{extraCount})
            </button>
          ) : (
            <span>+{extraCount} новостей</span>
          )}
          <span className="text-slate-500">всего {totalCount}</span>
        </div>
      ) : null}

      {items.length > 0 && error ? (
        <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-amber-300/20 bg-amber-300/[0.07] px-2 py-1 text-[9.5px] text-amber-100/85">
          <span className="flex min-w-0 items-center gap-1.5 truncate">
            <TriangleAlert size={11} className="shrink-0 text-amber-300" />
            <span className="truncate">{error}</span>
          </span>
          <button
            type="button"
            onClick={refresh}
            className="shrink-0 font-medium text-amber-200 underline decoration-amber-200/35 underline-offset-2 hover:text-amber-100"
          >
            Повторить
          </button>
        </div>
      ) : null}
    </section>
  )
}
