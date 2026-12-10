import { basename, dirname, join } from 'node:path'

export const PORTABLE_ASSET_NAME = 'Pulse-Overlay-portable.zip'
export const PORTABLE_SHA256_ASSET_NAME = `${PORTABLE_ASSET_NAME}.sha256`

export interface ReleaseAssetLike {
  name?: unknown
  browser_download_url?: unknown
  digest?: unknown
}

export interface SelectedReleaseAssets {
  downloadUrl: string | null
  sha256Url: string | null
  digestSha256: string | null
}

export interface InstallLayout {
  installRoot: string
  sourceDir: string
  payloadAppDir: string
  relaunchTarget: string
  isNestedApp: boolean
  hasNestedPayload: boolean
}

export interface PayloadValidationResult {
  valid: boolean
  payloadAppDir: string
  missing: string[]
}

export interface UpdaterScriptParams {
  parentPid: number
  installRoot: string
  sourceDir: string
  backupDir: string
  stageDir: string
  relaunchTarget: string
  logPath: string
  statusPath: string
  startedMarkerPath: string
  okMarkerPath: string
  waitPidTimeoutSec?: number
  okTimeoutSec?: number
  targetVersion?: string
}

export function parseSemver(raw: string): [number, number, number] | null {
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

export function isTrustedDownloadUrl(rawUrl: string): boolean {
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

export function selectReleaseAssets(assets: ReleaseAssetLike[]): SelectedReleaseAssets {
  const portableAsset = assets.find(
    (asset) =>
      typeof asset.name === 'string' &&
      asset.name.toLowerCase() === PORTABLE_ASSET_NAME.toLowerCase() &&
      typeof asset.browser_download_url === 'string'
  )

  const sha256Asset = assets.find(
    (asset) =>
      typeof asset.name === 'string' &&
      asset.name.toLowerCase() === PORTABLE_SHA256_ASSET_NAME.toLowerCase() &&
      typeof asset.browser_download_url === 'string'
  )

  let digestSha256: string | null = null
  if (
    portableAsset &&
    typeof portableAsset.digest === 'string' &&
    portableAsset.digest.toLowerCase().startsWith('sha256:')
  ) {
    const hex = portableAsset.digest.slice('sha256:'.length).trim().toLowerCase()
    if (/^[0-9a-f]{64}$/.test(hex)) {
      digestSha256 = hex
    }
  }

  return {
    downloadUrl:
      portableAsset && typeof portableAsset.browser_download_url === 'string'
        ? portableAsset.browser_download_url
        : null,
    sha256Url:
      sha256Asset && typeof sha256Asset.browser_download_url === 'string'
        ? sha256Asset.browser_download_url
        : null,
    digestSha256
  }
}

export function parseSha256Text(raw: string): string | null {
  const cleaned = raw.replace(/^\uFEFF/, '')
  const lines = cleaned.split(/\r?\n/)
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const match = trimmed.match(/^([0-9a-fA-F]{64})(?:\s+[* ]?.*)?$/)
    if (match) {
      return match[1].toLowerCase()
    }
  }
  return null
}

export function validateExtractedPayload(
  extractDir: string,
  pathExists: (path: string) => boolean
): PayloadValidationResult {
  const nestedAppDir = join(extractDir, 'app')
  const hasRootExe = pathExists(join(extractDir, 'Pulse Overlay.exe'))
  const hasNestedDir = pathExists(nestedAppDir)
  const payloadAppDir = !hasRootExe && hasNestedDir ? nestedAppDir : extractDir

  const requiredFiles = ['Pulse Overlay.exe', join('resources', 'app.asar')]
  const missing = requiredFiles.filter((relPath) => !pathExists(join(payloadAppDir, relPath)))

  return {
    valid: missing.length === 0,
    payloadAppDir,
    missing
  }
}

export function resolveInstallLayout(
  execPath: string,
  extractDir: string,
  pathExists: (path: string) => boolean
): InstallLayout {
  const exeDir = dirname(execPath)
  const isNestedApp = basename(exeDir).toLowerCase() === 'app'
  const installRoot = isNestedApp ? dirname(exeDir) : exeDir
  const hasNestedPayload = pathExists(join(extractDir, 'app', 'Pulse Overlay.exe'))
  const sourceDir = isNestedApp || !hasNestedPayload ? extractDir : join(extractDir, 'app')
  const payloadAppDir = hasNestedPayload ? join(extractDir, 'app') : extractDir
  const launcherPath = join(installRoot, 'Pulse Overlay Launcher.exe')
  const relaunchTarget = pathExists(launcherPath) ? launcherPath : execPath

  return {
    installRoot,
    sourceDir,
    payloadAppDir,
    relaunchTarget,
    isNestedApp,
    hasNestedPayload
  }
}

export function escapePsSingleQuoted(value: string): string {
  return value.replace(/'/g, "''")
}

/**
 * Builds a PowerShell one-liner (to be passed via -EncodedCommand) that launches
 * the updater .ps1 file as an independent hidden PowerShell process.
 *
 * Direct `spawn('powershell.exe', ..., { detached: true })` sets DETACHED_PROCESS
 * on Windows, which causes Windows PowerShell 5.1 to exit immediately with code 0
 * without running `-File`. Spawning via `Start-Process` avoids DETACHED_PROCESS
 * while creating a fully independent process that survives `app.quit()`.
 */
export function buildUpdaterLauncherCommand(scriptPath: string): string {
  const escaped = escapePsSingleQuoted(scriptPath.replace(/"/g, '`"'))
  return `Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList '-ExecutionPolicy Bypass -NoProfile -NonInteractive -WindowStyle Hidden -File "${escaped}"'`
}

export function buildUpdaterPowerShellScript(params: UpdaterScriptParams): string {
  const waitPidTimeoutSec = params.waitPidTimeoutSec ?? 30
  const okTimeoutSec = params.okTimeoutSec ?? 60
  const targetVersion = params.targetVersion ?? ''

  const lines = [
    "$ErrorActionPreference = 'Continue'",
    "$ProgressPreference = 'SilentlyContinue'",
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    '',
    `$logPath = '${escapePsSingleQuoted(params.logPath)}'`,
    `$statusPath = '${escapePsSingleQuoted(params.statusPath)}'`,
    `$startedMarker = '${escapePsSingleQuoted(params.startedMarkerPath)}'`,
    `$okMarker = '${escapePsSingleQuoted(params.okMarkerPath)}'`,
    `$parentPid = ${Math.trunc(params.parentPid)}`,
    `$installRoot = '${escapePsSingleQuoted(params.installRoot)}'`,
    `$backupDir = '${escapePsSingleQuoted(params.backupDir)}'`,
    `$sourceDir = '${escapePsSingleQuoted(params.sourceDir)}'`,
    `$relaunchTarget = '${escapePsSingleQuoted(params.relaunchTarget)}'`,
    `$stageDir = '${escapePsSingleQuoted(params.stageDir)}'`,
    `$targetVersion = '${escapePsSingleQuoted(targetVersion)}'`,
    `$waitPidTimeoutSec = ${Math.max(1, Math.trunc(waitPidTimeoutSec))}`,
    `$okTimeoutSec = ${Math.max(1, Math.trunc(okTimeoutSec))}`,
    '',
    'function Write-Log {',
    '  param([string]$Message)',
    '  try {',
    '    $dir = Split-Path -Parent $logPath',
    '    if ($dir -and -not (Test-Path -LiteralPath $dir)) {',
    '      New-Item -ItemType Directory -Path $dir -Force | Out-Null',
    '    }',
    "    $line = '[' + (Get-Date -Format 'o') + '] ' + $Message",
    '    [System.IO.File]::AppendAllText($logPath, $line + [Environment]::NewLine, [System.Text.UTF8Encoding]::new($false))',
    '  } catch {}',
    '}',
    '',
    'function Write-Status {',
    '  param(',
    '    [string]$Status,',
    '    [string]$Message,',
    '    [bool]$RolledBack = $false',
    '  )',
    '  try {',
    '    $dir = Split-Path -Parent $statusPath',
    '    if ($dir -and -not (Test-Path -LiteralPath $dir)) {',
    '      New-Item -ItemType Directory -Path $dir -Force | Out-Null',
    '    }',
    '    $obj = [ordered]@{',
    '      status = $Status',
    '      message = $Message',
    "      timestamp = (Get-Date -Format 'o')",
    '      logPath = $logPath',
    '      rolledBack = $RolledBack',
    '    }',
    '    if ($targetVersion) {',
    "      $obj['targetVersion'] = $targetVersion",
    '    }',
    '    $json = $obj | ConvertTo-Json -Compress',
    '    [System.IO.File]::WriteAllText($statusPath, $json, [System.Text.UTF8Encoding]::new($false))',
    '  } catch {}',
    '}',
    '',
    'function Stop-AppProcesses {',
    '  try {',
    "    Get-Process -Name 'Pulse Overlay' -ErrorAction SilentlyContinue | Where-Object {",
    '      $_.Path -and $_.Path.StartsWith($installRoot, [System.StringComparison]::OrdinalIgnoreCase)',
    '    } | Stop-Process -Force -ErrorAction SilentlyContinue',
    '  } catch {}',
    '}',
    '',
    'function Cleanup-Stage {',
    '  try {',
    '    if (Test-Path -LiteralPath $stageDir) {',
    '      Remove-Item -LiteralPath $stageDir -Recurse -Force -ErrorAction SilentlyContinue',
    '    }',
    '  } catch {}',
    '}',
    '',
    '# 1. Signal immediate startup to parent process',
    'try {',
    "  $startedPayload = \"pid=$PID`r`ntime=$(Get-Date -Format 'o')`r`n\"",
    '  [System.IO.File]::WriteAllText($startedMarker, $startedPayload, [System.Text.UTF8Encoding]::new($false))',
    '} catch {',
    '  Write-Log ("Failed to write started marker: " + $_.Exception.Message)',
    '  exit 1',
    '}',
    'Write-Log ("Updater script started (updater PID=$PID, waiting for app PID=$parentPid)")',
    '',
    '# 2. Wait for parent app PID to exit (allows flushWebSessions to finish)',
    'try {',
    '  $proc = Get-Process -Id $parentPid -ErrorAction SilentlyContinue',
    '  if ($proc) {',
    '    Write-Log ("Waiting for app PID $parentPid (timeout ${waitPidTimeoutSec}s)...")',
    '    Wait-Process -Id $parentPid -Timeout $waitPidTimeoutSec -ErrorAction SilentlyContinue',
    '  }',
    '} catch {}',
    '',
    '$stillRunning = Get-Process -Id $parentPid -ErrorAction SilentlyContinue',
    'if ($stillRunning) {',
    '  Write-Log ("App PID $parentPid still alive after ${waitPidTimeoutSec}s, forcing stop")',
    '  Stop-Process -Id $parentPid -Force -ErrorAction SilentlyContinue',
    '  Start-Sleep -Milliseconds 500',
    '} else {',
    '  Write-Log ("App PID $parentPid exited cleanly")',
    '  Start-Sleep -Milliseconds 300',
    '}',
    'Stop-AppProcesses',
    'Start-Sleep -Milliseconds 300',
    '',
    '# 3. Backup current installation before copying new files',
    'Write-Log ("Creating backup: \'$installRoot\' -> \'$backupDir\'")',
    'if (-not (Test-Path -LiteralPath $backupDir)) {',
    '  New-Item -ItemType Directory -Path $backupDir -Force | Out-Null',
    '}',
    "& robocopy $installRoot $backupDir /E /IS /IT /XD 'pulse-profile' /R:2 /W:1 /NP /NFL /NDL /NJH /NJS | Out-Null",
    '$backupCode = $LASTEXITCODE',
    'Write-Log ("Backup robocopy exit code: $backupCode")',
    'if ($backupCode -ge 8) {',
    '  $errMsg = "Не удалось создать резервную копию перед обновлением (robocopy код $backupCode)"',
    '  Write-Log ("ERROR: " + $errMsg)',
    "  Write-Status -Status 'error' -Message $errMsg -RolledBack $false",
    '  Start-Process -FilePath $relaunchTarget -WorkingDirectory $installRoot',
    '  Cleanup-Stage',
    '  exit 1',
    '}',
    '',
    '# 4. Copy updated files into installRoot',
    'Write-Log ("Copying update: \'$sourceDir\' -> \'$installRoot\'")',
    "& robocopy $sourceDir $installRoot /E /IS /IT /XD 'pulse-profile' /R:5 /W:1 /NP /NFL /NDL /NJH /NJS | Out-Null",
    '$copyCode = $LASTEXITCODE',
    'Write-Log ("Update robocopy exit code: $copyCode")',
    'if ($copyCode -ge 8) {',
    '  $errMsg = "Ошибка копирования файлов обновления (robocopy код $copyCode). Выполнен откат к предыдущей версии."',
    '  Write-Log ("ERROR: " + $errMsg)',
    '  Stop-AppProcesses',
    '  Start-Sleep -Milliseconds 300',
    "  & robocopy $backupDir $installRoot /E /IS /IT /XD 'pulse-profile' /R:3 /W:1 /NP /NFL /NDL /NJH /NJS | Out-Null",
    '  Write-Log ("Rollback robocopy exit code: $LASTEXITCODE")',
    "  Write-Status -Status 'error' -Message $errMsg -RolledBack $true",
    '  Start-Process -FilePath $relaunchTarget -WorkingDirectory $installRoot',
    '  Cleanup-Stage',
    '  exit 1',
    '}',
    '',
    '# 5. Remove stale update.ok marker and launch new version',
    'if (Test-Path -LiteralPath $okMarker) {',
    '  Remove-Item -LiteralPath $okMarker -Force -ErrorAction SilentlyContinue',
    '}',
    'Write-Log ("Launching updated app: \'$relaunchTarget\'")',
    'try {',
    '  Start-Process -FilePath $relaunchTarget -WorkingDirectory $installRoot',
    '} catch {',
    '  $errMsg = "Не удалось запустить обновлённую версию: " + $_.Exception.Message + ". Выполнен откат."',
    '  Write-Log ("ERROR: " + $errMsg)',
    "  & robocopy $backupDir $installRoot /E /IS /IT /XD 'pulse-profile' /R:3 /W:1 /NP /NFL /NDL /NJH /NJS | Out-Null",
    '  Write-Log ("Rollback robocopy exit code: $LASTEXITCODE")',
    "  Write-Status -Status 'error' -Message $errMsg -RolledBack $true",
    '  Start-Process -FilePath $relaunchTarget -WorkingDirectory $installRoot',
    '  Cleanup-Stage',
    '  exit 1',
    '}',
    '',
    '# 6. Wait for update.ok marker from newly started app',
    'Write-Log ("Waiting for startup marker \'$okMarker\' (timeout ${okTimeoutSec}s)...")',
    '$deadline = (Get-Date).AddSeconds($okTimeoutSec)',
    '$okFound = $false',
    'while ((Get-Date) -lt $deadline) {',
    '  if (Test-Path -LiteralPath $okMarker) {',
    '    $okFound = $true',
    '    break',
    '  }',
    '  Start-Sleep -Milliseconds 500',
    '}',
    '',
    'if ($okFound) {',
    '  Write-Log ("Startup marker detected. Update completed successfully.")',
    "  Write-Status -Status 'success' -Message 'Обновление успешно установлено' -RolledBack $false",
    '  Remove-Item -LiteralPath $okMarker -Force -ErrorAction SilentlyContinue',
    '  Cleanup-Stage',
    '  exit 0',
    '}',
    '',
    '$errMsg = "Новая версия не подтвердила запуск за ${okTimeoutSec} сек. Выполнен откат к предыдущей версии."',
    'Write-Log ("ERROR: " + $errMsg)',
    'Stop-AppProcesses',
    'Start-Sleep -Milliseconds 500',
    "& robocopy $backupDir $installRoot /E /IS /IT /XD 'pulse-profile' /R:3 /W:1 /NP /NFL /NDL /NJH /NJS | Out-Null",
    'Write-Log ("Rollback robocopy exit code: $LASTEXITCODE")',
    "Write-Status -Status 'error' -Message $errMsg -RolledBack $true",
    'Start-Process -FilePath $relaunchTarget -WorkingDirectory $installRoot',
    'Cleanup-Stage',
    'exit 1'
  ]

  return lines.join('\r\n') + '\r\n'
}
