const clockFormatter = new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit',
  minute: '2-digit'
})

const dayFormatter = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long'
})

const relativeFormatter = new Intl.RelativeTimeFormat('ru', { numeric: 'auto' })

export function formatClock(date = new Date()): string {
  return clockFormatter.format(date)
}

export function formatTime(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '—' : clockFormatter.format(date)
}

export function formatRelative(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const diffSeconds = Math.round((date.getTime() - Date.now()) / 1000)
  const absolute = Math.abs(diffSeconds)

  if (absolute < 45) return 'только что'
  if (absolute < 3600) return relativeFormatter.format(Math.round(diffSeconds / 60), 'minute')
  if (absolute < 86_400) return relativeFormatter.format(Math.round(diffSeconds / 3600), 'hour')
  return relativeFormatter.format(Math.round(diffSeconds / 86_400), 'day')
}

export function localDateKey(date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function formatDateKey(dateKey: string): string {
  const date = new Date(`${dateKey}T12:00:00`)
  return Number.isNaN(date.getTime()) ? dateKey : dayFormatter.format(date)
}

export function formatHotkey(hotkey: string): string {
  return hotkey.replace('CommandOrControl', 'Ctrl').replaceAll('+', ' + ')
}

export function formatIpcError(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) return fallback
  const cleaned = error.message.replace(/^Error invoking remote method '[^']+':\s*/i, '').trim()
  return cleaned || fallback
}

export function formatRefreshInterval(seconds: number): string {
  if (seconds < 60) return `${seconds} сек`
  const minutes = seconds / 60
  return Number.isInteger(minutes) ? `${minutes} мин` : `${minutes.toFixed(1).replace('.', ',')} мин`
}
