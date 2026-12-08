import { app } from 'electron'
import type { UpdateInfo } from '../shared/types'

const RELEASES_LATEST_URL = 'https://api.github.com/repos/ShockArtur/Pulse-Overlay/releases/latest'
const REQUEST_TIMEOUT_MS = 8_000

function parseSemver(raw: string): [number, number, number] | null {
  const clean = raw.trim().replace(/^v/i, '').split('-')[0]
  const parts = clean.split('.').map((part) => Number.parseInt(part, 10))
  if (parts.length < 3 || parts.some((n) => !Number.isFinite(n) || n < 0)) return null
  return [parts[0], parts[1], parts[2]]
}

function isNewerVersion(latest: string, current: string): boolean {
  const a = parseSemver(latest)
  const b = parseSemver(current)
  if (!a || !b) return false
  for (let i = 0; i < 3; i += 1) {
    if (a[i] > b[i]) return true
    if (a[i] < b[i]) return false
  }
  return false
}

export async function checkForUpdates(): Promise<UpdateInfo> {
  const currentVersion = app.getVersion()
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const response = await fetch(RELEASES_LATEST_URL, {
      signal: controller.signal,
      headers: {
        accept: 'application/vnd.github+json',
        'user-agent': `PulseOverlay/${currentVersion}`
      }
    })
    if (!response.ok) {
      return {
        available: false,
        currentVersion,
        latestVersion: currentVersion,
        releaseUrl: 'https://github.com/ShockArtur/Pulse-Overlay/releases',
        downloadUrl: null
      }
    }

    const payload = (await response.json()) as {
      tag_name?: unknown
      html_url?: unknown
      assets?: Array<{ name?: unknown; browser_download_url?: unknown }>
    }

    const tag = typeof payload.tag_name === 'string' ? payload.tag_name.trim() : ''
    const latestVersion = tag.replace(/^v/i, '') || currentVersion
    const releaseUrl =
      typeof payload.html_url === 'string' && payload.html_url.startsWith('https://')
        ? payload.html_url
        : 'https://github.com/ShockArtur/Pulse-Overlay/releases'

    const assets = Array.isArray(payload.assets) ? payload.assets : []
    const preferredAsset =
      assets.find(
        (asset) =>
          typeof asset.name === 'string' &&
          asset.name.toLowerCase().endsWith('.zip') &&
          typeof asset.browser_download_url === 'string'
      ) ??
      assets.find(
        (asset) =>
          typeof asset.name === 'string' &&
          asset.name.toLowerCase().endsWith('.exe') &&
          typeof asset.browser_download_url === 'string'
      )

    const downloadUrl =
      preferredAsset && typeof preferredAsset.browser_download_url === 'string'
        ? preferredAsset.browser_download_url
        : null

    return {
      available: isNewerVersion(latestVersion, currentVersion),
      currentVersion,
      latestVersion,
      releaseUrl,
      downloadUrl
    }
  } catch {
    return {
      available: false,
      currentVersion,
      latestVersion: currentVersion,
      releaseUrl: 'https://github.com/ShockArtur/Pulse-Overlay/releases',
      downloadUrl: null
    }
  } finally {
    clearTimeout(timeout)
  }
}
