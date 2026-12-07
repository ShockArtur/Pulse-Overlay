import type { JSX, MouseEvent } from 'react'
import { ExternalLink, EyeOff, Newspaper, RefreshCw, TriangleAlert } from 'lucide-react'
import { useNews } from '../hooks/useNews'
import { formatRelative } from '../utils/format'
import { SectionHeader } from './SectionHeader'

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
  onHide: () => void
}

export function NewsWidget({ feeds, onHide }: NewsWidgetProps): JSX.Element {
  const { items, errors, loading, refreshing, error, fetchedAt, refresh } = useNews(feeds)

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
            <span className="text-[10px] text-slate-400">RSS · каждые 15 минут</span>
          )
        }
        action={
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={refresh}
              className="flex size-6 items-center justify-center rounded-md text-slate-500 transition hover:bg-white/[0.06] hover:text-slate-200"
              title="Обновить новости"
              aria-label="Обновить новости"
            >
              <RefreshCw size={12} className={refreshing || loading ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              onClick={onHide}
              className="flex size-6 items-center justify-center rounded-md text-slate-500 transition hover:bg-rose-300/10 hover:text-rose-200"
              title="Скрыть блок «Новости»"
              aria-label="Скрыть блок Новости"
            >
              <EyeOff size={12} />
            </button>
          </div>
        }
      />

      {loading && items.length === 0 ? (
        <div className="mt-1 divide-y divide-white/[0.05]">
          <SkeletonItem />
          <SkeletonItem />
          <SkeletonItem />
          <SkeletonItem />
        </div>
      ) : items.length === 0 ? (
        <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-300/15 bg-amber-300/[0.055] px-2.5 py-2 text-[10px] leading-snug text-amber-100/75">
          <TriangleAlert size={12} className="mt-0.5 shrink-0" />
          <div className="min-w-0">
            <p>{error ?? 'Не удалось получить ни одной ленты.'}</p>
            <button
              type="button"
              onClick={refresh}
              className="mt-1 text-[10px] font-medium text-amber-200 underline decoration-amber-200/30 underline-offset-2 hover:decoration-amber-200"
            >
              Попробовать снова
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-0.5 divide-y divide-white/[0.055]">
          {items.map((item, index) => (
            <a
              key={item.id}
              href={item.link}
              onClick={(event) => openLink(event, item.link)}
              className="group flex items-start gap-2 py-1 outline-none"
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
          ))}
        </div>
      )}

      {items.length > 0 && (error || errors.length > 0) ? (
        <p
          className="mt-1 border-t border-white/[0.05] pt-1.5 text-[9px] text-amber-200/50"
          title={error ?? errors.map((item) => `${item.feed}: ${item.message}`).join('\n')}
        >
          Часть лент недоступна ({errors.length || 1}) — показаны остальные.
        </p>
      ) : null}
    </section>
  )
}
