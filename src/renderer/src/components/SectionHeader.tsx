import type { JSX, ReactNode } from 'react'
import { CornerDownLeft, EyeOff, Maximize2, RefreshCw } from 'lucide-react'

interface SectionHeaderProps {
  icon: ReactNode
  title: string
  meta?: ReactNode
  action?: ReactNode
  extraAction?: ReactNode
  onRefresh?: () => void
  refreshing?: boolean
  refreshTitle?: string
  onDetach?: () => void
  detachTitle?: string
  onAttach?: () => void
  attachTitle?: string
  detached?: boolean
  onHide?: () => void
  hideTitle?: string
}

export function SectionHeader({
  icon,
  title,
  meta,
  action,
  extraAction,
  onRefresh,
  refreshing = false,
  refreshTitle,
  onDetach,
  detachTitle,
  onAttach,
  attachTitle,
  detached = false,
  onHide,
  hideTitle
}: SectionHeaderProps): JSX.Element {
  const resolvedAction =
    action ??
    (extraAction || onRefresh || onDetach || onAttach || onHide ? (
      <div className="no-drag flex items-center gap-0.5">
        {extraAction}
        {onRefresh ? (
          <button
            type="button"
            onClick={onRefresh}
            className="flex size-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-white/[0.06] hover:text-slate-200"
            title={refreshTitle ?? `Обновить: ${title}`}
            aria-label={refreshTitle ?? `Обновить ${title}`}
          >
            <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
          </button>
        ) : null}
        {onDetach ? (
          <button
            type="button"
            onClick={onDetach}
            className="flex size-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-cyan-300/10 hover:text-cyan-200"
            title={detachTitle ?? `Вынести блок «${title}» в отдельное окно`}
            aria-label={detachTitle ?? `Вынести блок ${title} в отдельное окно`}
          >
            <Maximize2 size={11} />
          </button>
        ) : null}
        {onAttach ? (
          <button
            type="button"
            onClick={onAttach}
            className="flex size-6 items-center justify-center rounded-md text-cyan-200/80 transition hover:bg-cyan-300/15 hover:text-cyan-100"
            title={attachTitle ?? `Вернуть блок «${title}» в основное окно`}
            aria-label={attachTitle ?? `Вернуть блок ${title} в основное окно`}
          >
            <CornerDownLeft size={12} />
          </button>
        ) : null}
        {onHide ? (
          <button
            type="button"
            onClick={onHide}
            className="flex size-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-rose-300/10 hover:text-rose-200"
            title={hideTitle ?? `Скрыть блок «${title}»`}
            aria-label={hideTitle ?? `Скрыть блок ${title}`}
          >
            <EyeOff size={12} />
          </button>
        ) : null}
      </div>
    ) : null)

  return (
    <div className={`flex items-center gap-2.5 ${detached ? 'drag-region cursor-grab' : ''}`}>
      <div className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.055] text-slate-300">
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="shrink-0 text-[13px] font-semibold tracking-[0.01em] text-slate-100">
            {title}
          </h2>
          {meta ? <div className="min-w-0 truncate">{meta}</div> : null}
        </div>
      </div>
      {resolvedAction}
    </div>
  )
}
