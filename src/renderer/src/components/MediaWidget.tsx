import type { CSSProperties, JSX } from 'react'
import {
  CornerDownLeft,
  ExternalLink,
  EyeOff,
  Maximize2,
  Music2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX
} from 'lucide-react'
import { useMedia } from '../hooks/useMedia'

interface MediaWidgetProps {
  detached?: boolean
  onDetach?: () => void
  onAttach?: () => void
  onHide?: () => void
}

function formatMediaTime(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec))
  const hours = Math.floor(safe / 3600)
  const mins = Math.floor((safe % 3600) / 60)
  const secs = safe % 60
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export function MediaWidget({
  detached = false,
  onDetach,
  onAttach,
  onHide
}: MediaWidgetProps): JSX.Element {
  const {
    state,
    displayVolume,
    displayPositionSec,
    sendAction,
    focusSource,
    changeVolume,
    commitVolume,
    changeSeek,
    commitSeek
  } = useMedia()
  const effectiveVolume = state.muted ? 0 : displayVolume
  const trackLabel = state.title
    ? state.artist
      ? `${state.artist} — ${state.title}`
      : state.title
    : 'Медиа и громкость'

  const VolumeIcon =
    state.muted || effectiveVolume === 0 ? VolumeX : effectiveVolume < 50 ? Volume1 : Volume2

  const hasTimeline = state.durationSec > 0
  const maxDuration = hasTimeline ? Math.max(1, Math.round(state.durationSec)) : 1
  const currentPos = hasTimeline ? Math.min(maxDuration, Math.round(displayPositionSec)) : 0
  const timelinePercent = hasTimeline ? Math.min(100, Math.max(0, (currentPos / maxDuration) * 100)) : 0

  return (
    <section className="glass-card animate-rise-in px-2.5 py-1.5">
      <div className={`flex items-center justify-between gap-2 ${detached ? 'drag-region cursor-grab' : ''}`}>
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <Music2
            size={11}
            className={`shrink-0 ${state.playing ? 'text-cyan-300' : 'text-slate-400'}`}
          />
          <p className="truncate text-[9.5px] font-medium text-slate-300" title={trackLabel}>
            {trackLabel}
          </p>
        </div>

        <div className="no-drag flex shrink-0 items-center gap-0.5">
          {state.supported ? (
            <button
              type="button"
              disabled={!state.hasSession}
              onClick={focusSource}
              className="flex size-5 items-center justify-center rounded text-slate-400 transition hover:bg-cyan-300/10 hover:text-cyan-200 disabled:cursor-default disabled:opacity-35"
              title={
                state.hasSession
                  ? 'Перейти на источник музыки'
                  : 'Нет активного источника музыки'
              }
              aria-label="Перейти на источник музыки"
            >
              <ExternalLink size={10} />
            </button>
          ) : null}
          {onDetach ? (
            <button
              type="button"
              onClick={onDetach}
              className="flex size-5 items-center justify-center rounded text-slate-400 transition hover:bg-cyan-300/10 hover:text-cyan-200"
              title="Вынести блок «Медиа» в отдельное окно"
              aria-label="Вынести блок Медиа в отдельное окно"
            >
              <Maximize2 size={10} />
            </button>
          ) : null}
          {onAttach ? (
            <button
              type="button"
              onClick={onAttach}
              className="flex size-5 items-center justify-center rounded text-cyan-200/80 transition hover:bg-cyan-300/15 hover:text-cyan-100"
              title="Вернуть блок «Медиа» в основное окно"
              aria-label="Вернуть блок Медиа в основное окно"
            >
              <CornerDownLeft size={10} />
            </button>
          ) : null}
          {!detached && onHide ? (
            <button
              type="button"
              onClick={onHide}
              className="flex size-5 items-center justify-center rounded text-slate-400 transition hover:bg-rose-300/10 hover:text-rose-200"
              title="Скрыть блок «Медиа»"
              aria-label="Скрыть блок Медиа"
            >
              <EyeOff size={10} />
            </button>
          ) : null}
        </div>
      </div>

      {/* Строка 2: кнопки управления + громкость */}
      <div className="mt-1 flex items-center gap-1.5">
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            disabled={!state.supported}
            onClick={() => sendAction('previous')}
            className="flex size-6 items-center justify-center rounded-md text-slate-300 transition hover:bg-white/[0.07] hover:text-white active:scale-95 disabled:opacity-40"
            title="Предыдущий трек"
            aria-label="Предыдущий трек"
          >
            <SkipBack size={12} />
          </button>
          <button
            type="button"
            disabled={!state.supported}
            onClick={() => sendAction('playPause')}
            className={`flex size-6 items-center justify-center rounded-md border transition active:scale-95 disabled:opacity-40 ${
              state.playing
                ? 'border-cyan-300/35 bg-cyan-300/15 text-cyan-100 hover:bg-cyan-300/25'
                : 'border-white/10 bg-white/[0.05] text-slate-100 hover:bg-white/[0.1]'
            }`}
            title={state.playing ? 'Пауза' : 'Запуск'}
            aria-label={state.playing ? 'Пауза' : 'Запуск'}
          >
            {state.playing ? <Pause size={12} /> : <Play size={12} className="translate-x-[0.5px]" />}
          </button>
          <button
            type="button"
            disabled={!state.supported}
            onClick={() => sendAction('next')}
            className="flex size-6 items-center justify-center rounded-md text-slate-300 transition hover:bg-white/[0.07] hover:text-white active:scale-95 disabled:opacity-40"
            title="Следующий трек"
            aria-label="Следующий трек"
          >
            <SkipForward size={12} />
          </button>
        </div>

        <span className="h-3.5 w-px shrink-0 bg-white/10" aria-hidden="true" />

        <div className="no-section-drag flex min-w-0 flex-1 items-center gap-1.5">
          <button
            type="button"
            disabled={!state.supported}
            onClick={() => sendAction('toggleMute')}
            className={`flex size-5 shrink-0 items-center justify-center rounded transition hover:bg-white/[0.07] active:scale-95 disabled:opacity-40 ${
              state.muted ? 'text-amber-300' : 'text-slate-300 hover:text-white'
            }`}
            title={state.muted ? 'Включить звук' : 'Выключить звук'}
            aria-label={state.muted ? 'Включить звук' : 'Выключить звук'}
          >
            <VolumeIcon size={12} />
          </button>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            disabled={!state.supported}
            value={effectiveVolume}
            draggable={false}
            onDragStart={(event) => event.preventDefault()}
            onMouseDown={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
            onChange={(event) => changeVolume(Number(event.target.value))}
            onMouseUp={(event) => commitVolume(Number(event.currentTarget.value))}
            onTouchEnd={(event) => commitVolume(Number(event.currentTarget.value))}
            onKeyUp={(event) => commitVolume(Number(event.currentTarget.value))}
            aria-label="Громкость системы"
            className="range-compact min-w-0 flex-1 cursor-pointer disabled:opacity-40"
            style={{ '--range-progress': `${effectiveVolume}%` } as CSSProperties}
          />
          <span className="w-7 shrink-0 text-right font-mono text-[9.5px] tabular-nums text-slate-400">
            {effectiveVolume}%
          </span>
        </div>
      </div>

      {/* Строка 3: таймлайн трека */}
      <div className="no-section-drag mt-1 flex items-center gap-1.5 px-0.5">
        <span className="w-8 shrink-0 font-mono text-[8.5px] tabular-nums text-slate-400">
          {hasTimeline ? formatMediaTime(currentPos) : '00:00'}
        </span>
        <input
          type="range"
          min={0}
          max={maxDuration}
          step={1}
          disabled={!state.supported || !hasTimeline}
          value={currentPos}
          draggable={false}
          onDragStart={(event) => event.preventDefault()}
          onMouseDown={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
          onChange={(event) => changeSeek(Number(event.target.value))}
          onMouseUp={(event) => commitSeek(Number(event.currentTarget.value))}
          onTouchEnd={(event) => commitSeek(Number(event.currentTarget.value))}
          onKeyUp={(event) => commitSeek(Number(event.currentTarget.value))}
          aria-label="Таймлайн трека"
          className="range-compact min-w-0 flex-1 cursor-pointer disabled:cursor-default disabled:opacity-35"
          style={{ '--range-progress': `${timelinePercent}%` } as CSSProperties}
        />
        <span className="w-8 shrink-0 text-right font-mono text-[8.5px] tabular-nums text-slate-500">
          {hasTimeline ? formatMediaTime(maxDuration) : '--:--'}
        </span>
      </div>
    </section>
  )
}
