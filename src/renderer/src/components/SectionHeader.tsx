import type { JSX, ReactNode } from 'react'

interface SectionHeaderProps {
  icon: ReactNode
  title: string
  meta?: ReactNode
  action?: ReactNode
}

export function SectionHeader({ icon, title, meta, action }: SectionHeaderProps): JSX.Element {
  return (
    <div className="flex items-center gap-2.5">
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
      {action}
    </div>
  )
}
