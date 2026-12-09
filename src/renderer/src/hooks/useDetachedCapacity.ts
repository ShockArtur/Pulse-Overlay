import { useEffect, useState } from 'react'

/**
 * Computes how many rows fit into the current window height when a section
 * is popped out into a standalone window and resized vertically.
 */
export function useDetachedCapacity(
  detached: boolean,
  headerPx: number,
  rowPx: number,
  minCount: number,
  maxCount: number
): number {
  const [height, setHeight] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerHeight : 0
  )

  useEffect(() => {
    if (!detached || typeof window === 'undefined') return
    const update = (): void => setHeight(window.innerHeight)
    update()
    window.addEventListener('resize', update)
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null
    observer?.observe(document.documentElement)
    return () => {
      window.removeEventListener('resize', update)
      observer?.disconnect()
    }
  }, [detached])

  if (!detached || height <= 0) return minCount
  const available = Math.max(0, height - headerPx)
  const fitted = Math.floor(available / rowPx)
  return Math.max(minCount, Math.min(maxCount, fitted))
}
