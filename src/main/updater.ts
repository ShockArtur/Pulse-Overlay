import { app } from 'electron'
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync } from 'node:fs'
import { appendFile, mkdir, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import type { UpdateInfo } from '../shared/types'

const execFileAsync = promisify(execFile)

const RELEASES_LATEST_URL = 'https://api.github.com/repos/ShockArtur/Pulse-Overlay/releases/latest'
const RELEASES_WEB_LATEST_URL = 'https://github.com/ShockArtur/Pulse-Overlay/releases/latest'
const PORTABLE_ASSET_NAME = 'Pulse-Overlay-portable.zip'
const LATEST_PORTABLE_ZIP_URL =
  `https://github.com/ShockArtur/Pulse-Overlay/releases/latest/download/${PORTABLE_ASSET_NAME}`
const REQUEST_TIMEOUT_MS = 8_000
const expectedSha256ByUrl = new Map<string, string>()

async function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(filePath)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()))
    stream.on('error', reject)
  })
}

function parseSemver(raw: string): [number, number, number] | null {
  const clean = raw.trim().replace(/^v/i, '').split('-')[0]
  const parts = clean.split('.').map((part) => Number.parseInt(part, 10))
  if (parts.length < 3 || parts.some((n) => !Number.isFinite(n) || n < 0)) return null
  return [parts[0], parts[1], parts[2]]
}

export function isNewerVersion(latest: string, current: string): boolean {
  const a = parseSemver(latest)
  const b = parseSemver(current)
  if (!a || !b) return false
  for (let i = 0; i < 3; i += 1) {
    if (a[i] > b[i]) return true
    if (a[i] < b[i]) return false
  }
  return false
}

async function checkViaLatestRedirect(
  currentVersion: string,
  signal: AbortSignal
): Promise<UpdateInfo | null> {
  try {
    const response = await fetch(RELEASES_WEB_LATEST_URL, {
      method: 'HEAD',
      redirect: 'manual',
      signal,
      headers: { 'user-agent': `PulseOverlay/${currentVersion}` }
    })
    const location = response.headers.get('location') ?? ''
    const match = location.match(/\/releases\/tag\/v?(\d+\.\d+\.\d+(?:[-+][^\s/]+)?)/i)
    if (!match) return null
    const latestVersion = match[1]
    return {
      available: isNewerVersion(latestVersion, currentVersion),
      currentVersion,
      latestVersion,
      releaseUrl: location.startsWith('https://') ? location : RELEASES_WEB_LATEST_URL,
      downloadUrl: LATEST_PORTABLE_ZIP_URL
    }
  } catch {
    return null
  }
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
      const fallback = await checkViaLatestRedirect(currentVersion, controller.signal)
      if (fallback) return fallback
      return {
        available: false,
        currentVersion,
        latestVersion: currentVersion,
        releaseUrl: 'https://github.com/ShockArtur/Pulse-Overlay/releases',
        downloadUrl: LATEST_PORTABLE_ZIP_URL
      }
    }

    const payload = (await response.json()) as {
      tag_name?: unknown
      html_url?: unknown
      assets?: Array<{ name?: unknown; browser_download_url?: unknown; digest?: unknown }>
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
          asset.name.toLowerCase() === PORTABLE_ASSET_NAME.toLowerCase() &&
          typeof asset.browser_download_url === 'string'
      ) ??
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
        : LATEST_PORTABLE_ZIP_URL

    if (
      preferredAsset &&
      typeof preferredAsset.digest === 'string' &&
      preferredAsset.digest.toLowerCase().startsWith('sha256:')
    ) {
      const hex = preferredAsset.digest.slice('sha256:'.length).trim().toLowerCase()
      if (/^[0-9a-f]{64}$/.test(hex)) {
        expectedSha256ByUrl.set(downloadUrl, hex)
      }
    }

    return {
      available: isNewerVersion(latestVersion, currentVersion),
      currentVersion,
      latestVersion,
      releaseUrl,
      downloadUrl
    }
  } catch {
    const fallback = await checkViaLatestRedirect(currentVersion, controller.signal)
    if (fallback) return fallback
    return {
      available: false,
      currentVersion,
      latestVersion: currentVersion,
      releaseUrl: 'https://github.com/ShockArtur/Pulse-Overlay/releases',
      downloadUrl: LATEST_PORTABLE_ZIP_URL
    }
  } finally {
    clearTimeout(timeout)
  }
}

function isTrustedDownloadUrl(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl)
    if (url.protocol !== 'https:') return false
    const host = url.hostname.toLowerCase()
    return (
      host === 'github.com' ||
      host.endsWith('.github.com') ||
      host.endsWith('.githubusercontent.com')
    )
  } catch {
    return false
  }
}

export async function downloadAndInstallUpdate(downloadUrl: string): Promise<void> {
  if (process.platform !== 'win32') {
    throw new Error('Автообновление поддерживается только на Windows')
  }
  if (!app.isPackaged) {
    throw new Error('Автообновление доступно только в собранной версии приложения')
  }
  if (!isTrustedDownloadUrl(downloadUrl)) {
    throw new Error('Недоверенный адрес загрузки обновления')
  }

  const stageDir = await mkdtemp(join(tmpdir(), 'pulse-update-'))
  const zipPath = join(stageDir, 'update.zip')
  const extractDir = join(stageDir, 'extracted')
  await mkdir(extractDir, { recursive: true })

  const controller = new AbortController()
  const INACTIVITY_MS = 60_000
  let inactivityTimer = setTimeout(() => controller.abort(), INACTIVITY_MS)
  const resetInactivity = (): void => {
    clearTimeout(inactivityTimer)
    inactivityTimer = setTimeout(() => controller.abort(), INACTIVITY_MS)
  }

  try {
    const response = await fetch(downloadUrl, {
      signal: controller.signal,
      redirect: 'follow',
      headers: { 'user-agent': `PulseOverlay/${app.getVersion()}` }
    })
    if (!response.ok) throw new Error(`Ошибка загрузки обновления: HTTP ${response.status}`)
    if (!response.body) throw new Error('Сервер не вернул файл обновления')

    resetInactivity()
    const watchdog = new Transform({
      transform(chunk, _encoding, callback) {
        resetInactivity()
        callback(null, chunk)
      }
    })
    await pipeline(
      Readable.fromWeb(response.body as unknown as import('node:stream/web').ReadableStream),
      watchdog,
      createWriteStream(zipPath)
    )
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Превышено время ожидания загрузки с GitHub (нет данных 60 сек)')
    }
    throw error
  } finally {
    clearTimeout(inactivityTimer)
  }

  const expectedSha256 = expectedSha256ByUrl.get(downloadUrl)
  if (expectedSha256) {
    const actualSha256 = await computeFileSha256(zipPath)
    if (actualSha256 !== expectedSha256) {
      throw new Error('Ошибка проверки целостности обновления (SHA-256 не совпадает)')
    }
  }

  await execFileAsync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`
    ],
    { windowsHide: true, timeout: 60_000 }
  )

  const exeDir = dirname(process.execPath)
  const isNestedApp = basename(exeDir).toLowerCase() === 'app'
  const installRoot = isNestedApp ? dirname(exeDir) : exeDir
  const hasNestedPayload = existsSync(join(extractDir, 'app', 'Pulse Overlay.exe'))
  const sourceDir =
    isNestedApp || !hasNestedPayload ? extractDir : join(extractDir, 'app')
  const relaunchTarget = existsSync(join(installRoot, 'Pulse Overlay Launcher.exe'))
    ? join(installRoot, 'Pulse Overlay Launcher.exe')
    : process.execPath

  const backupDir = join(stageDir, 'backup')
  const logPath = join(tmpdir(), 'pulse-update.log')
  const psEscape = (value: string): string => value.replace(/'/g, "''")
  const script = [
    '$ErrorActionPreference = "SilentlyContinue"',
    `$log = '${psEscape(logPath)}'`,
    `$parentPid = ${process.pid}`,
    `$installRoot = '${psEscape(installRoot)}'`,
    `$backupDir = '${psEscape(backupDir)}'`,
    `$sourceDir = '${psEscape(sourceDir)}'`,
    `$relaunchTarget = '${psEscape(relaunchTarget)}'`,
    `$stageDir = '${psEscape(stageDir)}'`,
    'Add-Content -Path $log -Value ("[" + (Get-Date -Format o) + "] Update started, waiting PID " + $parentPid)',
    'Wait-Process -Id $parentPid -Timeout 10 -ErrorAction SilentlyContinue',
    'Start-Sleep -Milliseconds 500',
    'Get-Process -Name "Pulse Overlay" -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($installRoot, [System.StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force -ErrorAction SilentlyContinue',
    'Start-Sleep -Milliseconds 300',
    '& robocopy $installRoot $backupDir /E /IS /IT /R:2 /W:1 | Out-Null',
    '& robocopy $sourceDir $installRoot /E /IS /IT /R:5 /W:1 | Out-Null',
    'Add-Content -Path $log -Value ("[" + (Get-Date -Format o) + "] Robocopy done, launching " + $relaunchTarget)',
    'Start-Process -FilePath $relaunchTarget -WorkingDirectory $installRoot',
    'Start-Sleep -Seconds 5',
    '$running = Get-Process -Name "Pulse Overlay" -ErrorAction SilentlyContinue',
    'if (-not $running) {',
    '  Add-Content -Path $log -Value ("[" + (Get-Date -Format o) + "] Relaunch failed, rolling back")',
    '  & robocopy $backupDir $installRoot /E /IS /IT /R:3 /W:1 | Out-Null',
    '  Start-Process -FilePath $relaunchTarget -WorkingDirectory $installRoot',
    '  Start-Sleep -Seconds 2',
    '}',
    'Remove-Item -LiteralPath $stageDir -Recurse -Force -ErrorAction SilentlyContinue',
    'exit 0'
  ].join('\r\n')
  const encoded = Buffer.from(script, 'utf16le').toString('base64')

  await appendFile(
    logPath,
    `[${new Date().toISOString()}] Spawning updater PowerShell (PID ${process.pid})\r\n`
  ).catch(() => undefined)

  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    }
  )
  child.unref()

  setTimeout(() => {
    app.quit()
  }, 250)
}
