import type { NotificationCapabilities } from '../shared/types'
import { getSystemNotificationStatus } from './systemNotifications'

function hasEnv(...names: string[]): boolean {
  return names.every((name) => Boolean(process.env[name]?.trim()))
}

/**
 * Capability probe for the integration points that intentionally live outside
 * the renderer. Secrets are never returned to the UI — only booleans/reasons.
 */
export async function getNotificationCapabilities(
  requestSystemAccess = false
): Promise<NotificationCapabilities> {
  const platform = process.platform
  const matrixConfigured = hasEnv('MATRIX_HOMESERVER_URL', 'MATRIX_ACCESS_TOKEN')
  const telegramConfigured = hasEnv('TELEGRAM_API_ID', 'TELEGRAM_API_HASH', 'TELEGRAM_SESSION')
  const system = await getSystemNotificationStatus(requestSystemAccess)

  return {
    platform,
    system,
    matrix: {
      available: false,
      configured: matrixConfigured,
      reason: matrixConfigured
        ? 'Переменные Matrix найдены, но matrix-js-sdk ещё не подключён в main-процессе. См. README, раздел «Режим Б».'
        : 'Задайте MATRIX_HOMESERVER_URL и MATRIX_ACCESS_TOKEN в окружении main-процесса.'
    },
    telegram: {
      available: false,
      configured: telegramConfigured,
      reason: telegramConfigured
        ? 'Переменные Telegram найдены, но GramJS-клиент ещё не запущен. См. README, раздел «Режим Б».'
        : 'Задайте TELEGRAM_API_ID, TELEGRAM_API_HASH и TELEGRAM_SESSION для прямого MTProto-подключения.'
    }
  }
}
