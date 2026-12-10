import { app, shell } from 'electron'
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'
import type { LastUpdateStatus, UpdateInfo, UpdateProgress } from '../shared/types'
import {
  buildUpdaterLauncherCommand,
  buildUpdaterPowerShellScript,
  escapePsSingleQuoted,
  isNewerVersion,
  isTrustedDownloadUrl,
  parseSha256Text,
  PORTABLE_ASSET_NAME,
  PORTABLE_SHA256_ASSET_NAME,
  resolveInstallLayout,
  selectReleaseAssets,
  validateExtractedPayload
} from './updaterHelpers'

export { isNewerVersion }

const execFileAsync = promisify(execFile)

const RELEASES_LATEST_URL = 'https://api.github.com/repos/ShockArtur/Pulse-Overlay/releases/latest'
const RELEASES_WEB_LATEST_URL = 'https://github.com/ShockArtur/Pulse-Overlay/releases/latest'
const RELEASES_LIST_URL = 'https://github.com/ShockArtur/Pulse-Overlay/releases'
const LATEST_PORTABLE_ZIP_URL = `https://github.com/ShockArtur/Pulse-Overlay/releases/latest/download/${PORTABLE_ASSET_NAME}`
const LATEST_PORTABLE_SHA256_URL = `https://github.com/ShockArtur/Pulse-Overlay/releases/latest/download/${PORTABLE_SHA256_ASSET_NAME}`

const REQUEST_TIMEOUT_MS = 8_000
const SHA256_TIMEOUT_MS = 10_000
const DOWNLOAD_INACTIVITY_MS = 60_000
const STARTUP_HANDOFF_POLL_MS = 100
const STARTUP_HANDOFF_TIMEOUT_MS = 10_000
const PROGRESS_THROTTLE_MS = 100

const sha256UrlByDownloadUrl = new Map<string, string>()
const digestSha256ByDownloadUrl = new Map<string, string>()
const versionByDownloadUrl = new Map<string, string>()

const IDLE_PROGRESS: UpdateProgress = {
  active: false,
  stage: 'idle',
  percent: null,
  downloadedBytes: 0,
  totalBytes: null,
  message: ''
}

let updateInProgress = false
let currentProgress: UpdateProgress = { ...IDLE_PROGRESS }
let progressListener: ((progress: UpdateProgress) => void) | null = null

export function setUpdateProgressListener(
  listener: ((progress: UpdateProgress) => void) | null
): void {
  progressListener = listener
}

export function getUpdateProgress(): UpdateProgress {
  return { ...currentProgress }
}

function emitProgress(next: UpdateProgress): void {
  currentProgress = { ...next }
  try {
    progressListener?.(currentProgress)
  } catch {
    // Ignore listener errors during shutdown.
  }
}

export function getUpdateLogsDir(): string {
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    return join(process.env.LOCALAPPDATA, 'PulseOverlay', 'logs')
  }
  return join(app.getPath('userData'), 'logs')
}

export function getUpdateLogPath(): string {
  return join(getUpdateLogsDir(), 'update.log')
}

export function getUpdateStatusPath(): string {
  return join(getUpdateLogsDir(), 'last-update.json')
}

export function getUpdateOkMarkerPath(): string {
  return join(getUpdateLogsDir(), 'update.ok')
}

async function appendUpdateLog(message: string): Promise<void> {
  try {
    const logsDir = getUpdateLogsDir()
    await mkdir(logsDir, { recursive: true })
    await appendFile(
      getUpdateLogPath(),
      `[${new Date().toISOString()}] ${message}\r\n`,
      'utf8'
    )
  } catch {
    // Best-effort logging.
  }
}

/**
 * Called by main process right after creating the main window so the detached
 * PowerShell updater script knows the updated version booted successfully.
 */
export function markUpdateStartupOk(): void {
  try {
    const logsDir = getUpdateLogsDir()
    mkdirSync(logsDir, { recursive: true })
    const payload = `pid=${process.pid}\r\nversion=${app.getVersion()}\r\ntime=${new Date().toISOString()}\r\n`
    writeFileSync(getUpdateOkMarkerPath(), payload, 'utf8')
  } catch (error) {
    console.warn('[updater] Failed to write update.ok marker:', error)
  }
}

export async function getLastUpdateStatus(): Promise<LastUpdateStatus | null> {
  const statusPath = getUpdateStatusPath()
  if (!existsSync(statusPath)) return null
  try {
    const raw = await readFile(statusPath, 'utf8')
    const parsed = JSON.parse(raw.replace(/^\uFEFF/, '')) as Partial<LastUpdateStatus>
    if (
      (parsed.status !== 'success' && parsed.status !== 'error') ||
      typeof parsed.message !== 'string' ||
      typeof parsed.timestamp !== 'string'
    ) {
      return null
    }
    return {
      status: parsed.status,
      message: parsed.message,
      timestamp: parsed.timestamp,
      logPath: typeof parsed.logPath === 'string' && parsed.logPath ? parsed.logPath : getUpdateLogPath(),
      rolledBack: Boolean(parsed.rolledBack),
      targetVersion: typeof parsed.targetVersion === 'string' ? parsed.targetVersion : undefined
    }
  } catch {
    return null
  }
}

export async function dismissLastUpdateStatus(): Promise<void> {
  try {
    await rm(getUpdateStatusPath(), { force: true })
  } catch {
    // Ignore cleanup errors.
  }
}

export async function openUpdateLog(): Promise<void> {
  const logsDir = getUpdateLogsDir()
  const logPath = getUpdateLogPath()
  await mkdir(logsDir, { recursive: true })
  if (!existsSync(logPath)) {
    await writeFile(logPath, '', 'utf8')
  }
  const errorMessage = await shell.openPath(logPath)
  if (errorMessage) {
    throw new Error(`Не удалось открыть лог обновления: ${errorMessage}`)
  }
}

async function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(filePath)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()))
    stream.on('error', reject)
  })
}

async function fetchExpectedSha256(downloadUrl: string): Promise<string | null> {
  const explicitUrl = sha256UrlByDownloadUrl.get(downloadUrl)
  const candidateUrl =
    explicitUrl ??
    (downloadUrl.toLowerCase().endsWith(PORTABLE_ASSET_NAME.toLowerCase())
      ? `${downloadUrl}.sha256`
      : null)

  if (candidateUrl && isTrustedDownloadUrl(candidateUrl)) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), SHA256_TIMEOUT_MS)
    try {
      const response = await fetch(candidateUrl, {
        signal: controller.signal,
        redirect: 'follow',
        headers: { 'user-agent': `PulseOverlay/${app.getVersion()}` }
      })
      if (response.ok) {
        const text = await response.text()
        const parsed = parseSha256Text(text)
        if (parsed) {
          await appendUpdateLog(`Loaded expected SHA-256 from ${PORTABLE_SHA256_ASSET_NAME}`)
          return parsed
        }
        await appendUpdateLog(
          `WARNING: ${PORTABLE_SHA256_ASSET_NAME} was downloaded but did not contain a valid SHA-256 hash`
        )
      } else if (response.status === 404) {
        await appendUpdateLog(
          `WARNING: ${PORTABLE_SHA256_ASSET_NAME} not found in release (HTTP 404)`
        )
      } else {
        await appendUpdateLog(
          `WARNING: Failed to fetch ${PORTABLE_SHA256_ASSET_NAME} (HTTP ${response.status})`
        )
      }
    } catch (error) {
      await appendUpdateLog(
        `WARNING: Failed to fetch ${PORTABLE_SHA256_ASSET_NAME}: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    } finally {
      clearTimeout(timer)
    }
  }

  const digestHash = digestSha256ByDownloadUrl.get(downloadUrl)
  if (digestHash) {
    await appendUpdateLog('Using GitHub release asset digest for SHA-256 verification')
    return digestHash
  }

  await appendUpdateLog(
    `WARNING: No SHA-256 checksum available (${PORTABLE_SHA256_ASSET_NAME} missing); continuing without hash check`
  )
  return null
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
    sha256UrlByDownloadUrl.set(LATEST_PORTABLE_ZIP_URL, LATEST_PORTABLE_SHA256_URL)
    versionByDownloadUrl.set(LATEST_PORTABLE_ZIP_URL, latestVersion)
    return {
      available: isNewerVersion(latestVersion, currentVersion),
      currentVersion,
      latestVersion,
      releaseUrl: location.startsWith('https://') ? location : RELEASES_WEB_LATEST_URL,
      downloadUrl: LATEST_PORTABLE_ZIP_URL,
      sha256Url: LATEST_PORTABLE_SHA256_URL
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
        releaseUrl: RELEASES_LIST_URL,
        downloadUrl: LATEST_PORTABLE_ZIP_URL,
        sha256Url: LATEST_PORTABLE_SHA256_URL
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
        : RELEASES_LIST_URL

    const assets = Array.isArray(payload.assets) ? payload.assets : []
    const selected = selectReleaseAssets(assets)

    if (selected.downloadUrl) {
      versionByDownloadUrl.set(selected.downloadUrl, latestVersion)
      if (selected.sha256Url) {
        sha256UrlByDownloadUrl.set(selected.downloadUrl, selected.sha256Url)
      } else {
        sha256UrlByDownloadUrl.delete(selected.downloadUrl)
      }
      if (selected.digestSha256) {
        digestSha256ByDownloadUrl.set(selected.downloadUrl, selected.digestSha256)
      } else {
        digestSha256ByDownloadUrl.delete(selected.downloadUrl)
      }
    }

    return {
      available: isNewerVersion(latestVersion, currentVersion),
      currentVersion,
      latestVersion,
      releaseUrl,
      downloadUrl: selected.downloadUrl,
      sha256Url: selected.sha256Url
    }
  } catch {
    const fallback = await checkViaLatestRedirect(currentVersion, controller.signal)
    if (fallback) return fallback
    return {
      available: false,
      currentVersion,
      latestVersion: currentVersion,
      releaseUrl: RELEASES_LIST_URL,
      downloadUrl: LATEST_PORTABLE_ZIP_URL,
      sha256Url: LATEST_PORTABLE_SHA256_URL
    }
  } finally {
    clearTimeout(timeout)
  }
}

async function waitForStartedMarker(
  markerPath: string,
  isFailedEarly: () => boolean
): Promise<boolean> {
  const deadline = Date.now() + STARTUP_HANDOFF_TIMEOUT_MS
  while (Date.now() < deadline) {
    if (existsSync(markerPath)) return true
    if (isFailedEarly()) return false
    await new Promise((resolve) => setTimeout(resolve, STARTUP_HANDOFF_POLL_MS))
  }
  return existsSync(markerPath)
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
  if (updateInProgress) {
    throw new Error('Обновление уже выполняется')
  }

  updateInProgress = true
  let stageDir: string | null = null
  let handoffSucceeded = false

  emitProgress({
    active: true,
    stage: 'downloading',
    percent: 0,
    downloadedBytes: 0,
    totalBytes: null,
    message: 'Подготовка к загрузке обновления…'
  })

  try {
    await appendUpdateLog(
      `=== Starting update from v${app.getVersion()} (PID ${process.pid}) url=${downloadUrl} ===`
    )

    stageDir = await mkdtemp(join(tmpdir(), 'pulse-update-'))
    const zipPath = join(stageDir, 'update.zip')
    const extractDir = join(stageDir, 'extracted')
    await mkdir(extractDir, { recursive: true })

    // 1. Download archive with inactivity watchdog and progress reporting
    const controller = new AbortController()
    let inactivityTimer = setTimeout(() => controller.abort(), DOWNLOAD_INACTIVITY_MS)
    const resetInactivity = (): void => {
      clearTimeout(inactivityTimer)
      inactivityTimer = setTimeout(() => controller.abort(), DOWNLOAD_INACTIVITY_MS)
    }

    try {
      const response = await fetch(downloadUrl, {
        signal: controller.signal,
        redirect: 'follow',
        headers: { 'user-agent': `PulseOverlay/${app.getVersion()}` }
      })
      if (!response.ok) {
        throw new Error(`Ошибка загрузки обновления: HTTP ${response.status}`)
      }
      if (!response.body) {
        throw new Error('Сервер не вернул файл обновления')
      }

      const rawLength = response.headers.get('content-length')
      const parsedLength = rawLength ? Number.parseInt(rawLength, 10) : Number.NaN
      const totalBytes = Number.isFinite(parsedLength) && parsedLength > 0 ? parsedLength : null
      let downloadedBytes = 0
      let lastEmitAt = 0
      let lastPercent = -1

      const reportDownloadProgress = (force = false): void => {
        const now = Date.now()
        const percent =
          totalBytes !== null ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)) : null
        if (!force && now - lastEmitAt < PROGRESS_THROTTLE_MS && percent === lastPercent) {
          return
        }
        lastEmitAt = now
        if (percent !== null) lastPercent = percent
        emitProgress({
          active: true,
          stage: 'downloading',
          percent,
          downloadedBytes,
          totalBytes,
          message: percent !== null ? `Скачивание: ${percent}%` : 'Скачивание обновления…'
        })
      }

      reportDownloadProgress(true)
      resetInactivity()

      const watchdog = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          resetInactivity()
          downloadedBytes += chunk.length
          reportDownloadProgress(false)
          callback(null, chunk)
        }
      })

      await pipeline(
        Readable.fromWeb(response.body as unknown as import('node:stream/web').ReadableStream),
        watchdog,
        createWriteStream(zipPath)
      )
      reportDownloadProgress(true)
      await appendUpdateLog(`Downloaded archive (${downloadedBytes} bytes) to ${zipPath}`)
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('Превышено время ожидания загрузки с GitHub (нет данных 60 сек)')
      }
      throw error
    } finally {
      clearTimeout(inactivityTimer)
    }

    // 2. Verify SHA-256
    emitProgress({
      active: true,
      stage: 'verifying',
      percent: 100,
      downloadedBytes: 0,
      totalBytes: null,
      message: 'Проверка целостности (SHA-256)…'
    })

    const expectedSha256 = await fetchExpectedSha256(downloadUrl)
    if (expectedSha256) {
      const actualSha256 = await computeFileSha256(zipPath)
      if (actualSha256 !== expectedSha256) {
        await rm(zipPath, { force: true }).catch(() => undefined)
        await appendUpdateLog(
          `ERROR: SHA-256 mismatch! expected=${expectedSha256} actual=${actualSha256}`
        )
        throw new Error('Ошибка проверки целостности обновления (SHA-256 не совпадает)')
      }
      await appendUpdateLog(`SHA-256 verified OK (${actualSha256})`)
    }

    // 3. Extract archive
    emitProgress({
      active: true,
      stage: 'extracting',
      percent: null,
      downloadedBytes: 0,
      totalBytes: null,
      message: 'Распаковка обновления…'
    })

    await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Expand-Archive -LiteralPath '${escapePsSingleQuoted(zipPath)}' -DestinationPath '${escapePsSingleQuoted(extractDir)}' -Force`
      ],
      { windowsHide: true, timeout: 60_000 }
    )
    await appendUpdateLog(`Extracted archive to ${extractDir}`)

    // 4. Validate extracted payload before quitting
    const validation = validateExtractedPayload(extractDir, existsSync)
    if (!validation.valid) {
      await appendUpdateLog(
        `ERROR: Extracted payload invalid, missing: ${validation.missing.join(', ')}`
      )
      throw new Error(
        `Архив обновления повреждён: отсутствуют файлы (${validation.missing.join(', ')})`
      )
    }
    await appendUpdateLog(`Payload validated OK (${validation.payloadAppDir})`)

    // 5. Prepare PowerShell updater script (UTF-8 with BOM)
    const layout = resolveInstallLayout(process.execPath, extractDir, existsSync)
    const backupDir = join(stageDir, 'backup')
    const startedMarkerPath = join(stageDir, 'update.started')
    const scriptPath = join(stageDir, 'apply-update.ps1')
    const logPath = getUpdateLogPath()
    const statusPath = getUpdateStatusPath()
    const okMarkerPath = getUpdateOkMarkerPath()

    const scriptContent = buildUpdaterPowerShellScript({
      parentPid: process.pid,
      installRoot: layout.installRoot,
      sourceDir: layout.sourceDir,
      backupDir,
      stageDir,
      relaunchTarget: layout.relaunchTarget,
      logPath,
      statusPath,
      startedMarkerPath,
      okMarkerPath,
      waitPidTimeoutSec: 30,
      okTimeoutSec: 60,
      targetVersion: versionByDownloadUrl.get(downloadUrl)
    })

    // UTF-8 with BOM so Windows PowerShell 5.1 reads Cyrillic paths and messages accurately.
    await writeFile(scriptPath, `\uFEFF${scriptContent}`, 'utf8')
    await appendUpdateLog(
      `Prepared updater script: ${scriptPath} (installRoot=${layout.installRoot}, sourceDir=${layout.sourceDir}, relaunch=${layout.relaunchTarget})`
    )

    // 6. Launch detached PowerShell and wait for update.started marker (up to 10s)
    emitProgress({
      active: true,
      stage: 'launching',
      percent: null,
      downloadedBytes: 0,
      totalBytes: null,
      message: 'Запуск установщика…'
    })

    let failedEarly = false
    let spawnErrMessage: string | null = null

    const launcherCommand = buildUpdaterLauncherCommand(scriptPath)
    const encodedLauncher = Buffer.from(launcherCommand, 'utf16le').toString('base64')

    const child = spawn(
      'powershell.exe',
      [
        '-ExecutionPolicy',
        'Bypass',
        '-NoProfile',
        '-NonInteractive',
        '-WindowStyle',
        'Hidden',
        '-EncodedCommand',
        encodedLauncher
      ],
      {
        detached: false,
        stdio: 'ignore',
        windowsHide: true
      }
    )

    child.once('error', (err) => {
      failedEarly = true
      spawnErrMessage = err.message
    })
    child.once('exit', (code) => {
      if (code && code !== 0 && !existsSync(startedMarkerPath)) {
        failedEarly = true
        spawnErrMessage = `лаунчер завершился с кодом ${code}`
      }
    })

    const started = await waitForStartedMarker(startedMarkerPath, () => failedEarly)
    child.unref()

    if (!started) {
      await appendUpdateLog(
        `ERROR: Updater failed to confirm startup within ${STARTUP_HANDOFF_TIMEOUT_MS}ms${
          spawnErrMessage ? ` (${spawnErrMessage})` : ''
        }`
      )
      throw new Error('Не удалось запустить установщик')
    }

    handoffSucceeded = true
    await appendUpdateLog(
      `Updater startup confirmed (update.started detected). Requesting app.quit() for PID ${process.pid}`
    )
    app.quit()
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await appendUpdateLog(`ERROR: Update aborted: ${message}`)
    if (stageDir && !handoffSucceeded) {
      await rm(stageDir, { recursive: true, force: true }).catch(() => undefined)
    }
    updateInProgress = false
    emitProgress({
      active: false,
      stage: 'error',
      percent: null,
      downloadedBytes: 0,
      totalBytes: null,
      message
    })
    throw error
  }
}
