import { useEffect, useRef } from 'react'
import type { JSX, PointerEvent as ReactPointerEvent } from 'react'
import type { WindowBounds } from '../../../shared/types'

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se'

interface ResizeHandlesProps {
  minWidth: number
  maxWidth: number
  minHeight: number
  maxHeight: number
  onResizeStateChange?: (resizing: boolean) => void
}

const CURSOR_MAP: Record<ResizeDir, string> = {
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize'
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)))
}

export function ResizeHandles({
  minWidth,
  maxWidth,
  minHeight,
  maxHeight,
  onResizeStateChange
}: ResizeHandlesProps): JSX.Element {
  const dragRef = useRef<{
    pointerId: number
    dir: ResizeDir
    startScreenX: number
    startScreenY: number
    startBounds: WindowBounds | null
    latestBounds: WindowBounds | null
    hasMoved: boolean
    rafId: number
    cancelled: boolean
  } | null>(null)

  useEffect(() => {
    return () => {
      if (dragRef.current?.rafId) {
        window.cancelAnimationFrame(dragRef.current.rafId)
      }
      document.body.style.cursor = ''
    }
  }, [])

  const computeBounds = (
    start: WindowBounds,
    dx: number,
    dy: number,
    dir: ResizeDir
  ): WindowBounds => {
    let { x, y, width, height } = start

    if (dir.includes('e')) {
      width = clamp(start.width + dx, minWidth, maxWidth)
    } else if (dir.includes('w')) {
      width = clamp(start.width - dx, minWidth, maxWidth)
      x = start.x + (start.width - width)
    }

    if (dir.includes('s')) {
      height = clamp(start.height + dy, minHeight, maxHeight)
    } else if (dir.includes('n')) {
      height = clamp(start.height - dy, minHeight, maxHeight)
      y = start.y + (start.height - height)
    }

    return { x, y, width, height }
  }

  const onPointerDown = (dir: ResizeDir) => (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()

    const target = event.currentTarget
    target.setPointerCapture(event.pointerId)

    const session = {
      pointerId: event.pointerId,
      dir,
      startScreenX: event.screenX,
      startScreenY: event.screenY,
      startBounds: null as WindowBounds | null,
      latestBounds: null as WindowBounds | null,
      hasMoved: false,
      rafId: 0,
      cancelled: false
    }
    dragRef.current = session
    document.body.style.cursor = CURSOR_MAP[dir]
    onResizeStateChange?.(true)

    void window.widgetApi.window
      .getBounds()
      .then((bounds) => {
        if (dragRef.current !== session || session.cancelled) return
        session.startBounds = bounds
      })
      .catch(() => {
        if (dragRef.current === session) {
          dragRef.current = null
          document.body.style.cursor = ''
          onResizeStateChange?.(false)
        }
      })
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const session = dragRef.current
    if (!session || session.pointerId !== event.pointerId || !session.startBounds) return

    const dx = event.screenX - session.startScreenX
    const dy = event.screenY - session.startScreenY
    if (!session.hasMoved && Math.abs(dx) < 2 && Math.abs(dy) < 2) return

    session.hasMoved = true
    const next = computeBounds(session.startBounds, dx, dy, session.dir)
    session.latestBounds = next

    if (!session.rafId) {
      const touchesHeight = session.dir.includes('n') || session.dir.includes('s')
      session.rafId = window.requestAnimationFrame(() => {
        session.rafId = 0
        if (dragRef.current !== session || !session.latestBounds) return
        void window.widgetApi.window.setBounds(session.latestBounds, {
          commit: false,
          manualHeight: touchesHeight
        })
      })
    }
  }

  const finishDrag = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const session = dragRef.current
    if (!session || session.pointerId !== event.pointerId) return

    session.cancelled = true
    if (session.rafId) {
      window.cancelAnimationFrame(session.rafId)
      session.rafId = 0
    }
    dragRef.current = null
    document.body.style.cursor = ''

    try {
      event.currentTarget.releasePointerCapture(event.pointerId)
    } catch {
      // Pointer capture may already be released.
    }

    if (session.hasMoved && session.startBounds) {
      const dx = event.screenX - session.startScreenX
      const dy = event.screenY - session.startScreenY
      const finalBounds = computeBounds(session.startBounds, dx, dy, session.dir)
      const touchesHeight = session.dir.includes('n') || session.dir.includes('s')
      void window.widgetApi.window
        .setBounds(finalBounds, { commit: true, manualHeight: touchesHeight })
        .finally(() => {
          onResizeStateChange?.(false)
        })
    } else {
      onResizeStateChange?.(false)
    }
  }

  const bind = (dir: ResizeDir) => ({
    onPointerDown: onPointerDown(dir),
    onPointerMove,
    onPointerUp: finishDrag,
    onPointerCancel: finishDrag
  })

  return (
    <>
      <div
        {...bind('n')}
        className="no-drag fixed inset-x-5 top-0 z-50 h-1.5 cursor-ns-resize"
        aria-hidden="true"
      />
      <div
        {...bind('s')}
        className="no-drag fixed inset-x-5 bottom-0 z-50 h-1.5 cursor-ns-resize"
        aria-hidden="true"
      />
      <div
        {...bind('w')}
        className="no-drag fixed inset-y-5 left-0 z-50 w-1.5 cursor-ew-resize"
        aria-hidden="true"
      />
      <div
        {...bind('e')}
        className="no-drag fixed inset-y-5 right-0 z-50 w-1.5 cursor-ew-resize"
        aria-hidden="true"
      />
      <div
        {...bind('nw')}
        className="no-drag fixed left-0 top-0 z-50 size-5 cursor-nwse-resize"
        aria-hidden="true"
      />
      <div
        {...bind('ne')}
        className="no-drag fixed right-0 top-0 z-50 size-5 cursor-nesw-resize"
        aria-hidden="true"
      />
      <div
        {...bind('sw')}
        className="no-drag fixed bottom-0 left-0 z-50 size-5 cursor-nesw-resize"
        aria-hidden="true"
      />
      <div
        {...bind('se')}
        title="Потяните, чтобы изменить размер окна"
        className="no-drag group fixed bottom-0 right-0 z-50 flex size-6 cursor-nwse-resize items-end justify-end pb-2 pr-2"
        aria-hidden="true"
      >
        <svg
          width="8"
          height="8"
          viewBox="0 0 8 8"
          className="text-slate-500/45 transition group-hover:text-cyan-300/90"
        >
          <path
            d="M7 1L1 7M7 4.5L4.5 7"
            stroke="currentColor"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
        </svg>
      </div>
    </>
  )
}
