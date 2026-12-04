import { useEffect, useSyncExternalStore } from 'react'
import { notificationService } from '../services/notificationService'
import type { MessengerSource } from '../../../shared/types'

export function useMessengerFeed(source: MessengerSource) {
  const snapshot = useSyncExternalStore(
    notificationService.subscribe,
    notificationService.getSnapshot,
    notificationService.getSnapshot
  )

  useEffect(() => {
    void notificationService.connect(source)
    return () => notificationService.disconnect()
  }, [source])

  return {
    snapshot,
    retry: () => notificationService.reconnect()
  }
}
