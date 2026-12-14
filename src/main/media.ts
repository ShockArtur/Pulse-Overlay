import { spawn } from 'node:child_process'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import type { MediaAction, MediaState } from '../shared/types'
import { broadcastToOverlayWindows } from './window'

const DEFAULT_MEDIA_STATE: MediaState = {
  supported: process.platform === 'win32',
  volume: 100,
  muted: false,
  playing: false,
  hasSession: false,
  title: '',
  artist: '',
  positionSec: 0,
  durationSec: 0,
  updatedAtMs: 0
}

let currentState: MediaState = { ...DEFAULT_MEDIA_STATE }
let worker: ChildProcessWithoutNullStreams | null = null
let restartTimer: ReturnType<typeof setTimeout> | null = null
let disposed = false
let lastSnapshotKey = ''

function buildMediaWorkerScript(): string {
  return `
$ProgressPreference = 'SilentlyContinue'
$WarningPreference = 'SilentlyContinue'
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::InputEncoding = [System.Text.Encoding]::UTF8

Add-Type -TypeDefinition @"
using System;
using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using System.Threading;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
public class MMDeviceEnumeratorCom {}

[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IMMDeviceEnumerator {
    int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IntPtr ppDevices);
    int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
}

[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IMMDevice {
    int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
}

[ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IAudioEndpointVolume {
    int RegisterControlChangeNotify(IntPtr pNotify);
    int UnregisterControlChangeNotify(IntPtr pNotify);
    int GetChannelCount(out uint pnChannelCount);
    int SetMasterVolumeLevel(float fLevelDB, ref Guid pguidEventContext);
    int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
    int GetMasterVolumeLevel(out float pfLevelDB);
    int GetMasterVolumeLevelScalar(out float pfLevel);
    int SetChannelVolumeLevel(uint nChannel, float fLevelDB, ref Guid pguidEventContext);
    int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, ref Guid pguidEventContext);
    int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
    int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
    int GetMute([MarshalAs(UnmanagedType.Bool)] out bool pbMute);
}

public static class PulseMediaNative {
    [DllImport("user32.dll")]
    private static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

    [DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool BringWindowToTop(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll")]
    private static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);

    [DllImport("kernel32.dll")]
    private static extern uint GetCurrentThreadId();

    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr hWnd);

    public static void FocusWindow(IntPtr hWnd) {
        if (hWnd == IntPtr.Zero) return;
        if (IsIconic(hWnd)) ShowWindow(hWnd, 9);
        IntPtr fg = GetForegroundWindow();
        uint dummy;
        uint fgThread = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out dummy) : 0;
        uint curThread = GetCurrentThreadId();
        bool attached = false;
        try {
            if (fgThread != 0 && fgThread != curThread) {
                attached = AttachThreadInput(curThread, fgThread, true);
            }
            BringWindowToTop(hWnd);
            SetForegroundWindow(hWnd);
        } finally {
            if (attached) AttachThreadInput(curThread, fgThread, false);
        }
    }

    public static void SendMediaKey(byte vk) {
        keybd_event(vk, 0, 0, UIntPtr.Zero);
        keybd_event(vk, 0, 2, UIntPtr.Zero);
    }

    private static IAudioEndpointVolume GetEndpoint(out IMMDeviceEnumerator enumerator, out IMMDevice dev) {
        enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorCom());
        Marshal.ThrowExceptionForHR(enumerator.GetDefaultAudioEndpoint(0, 1, out dev));
        Guid iid = typeof(IAudioEndpointVolume).GUID;
        object obj;
        Marshal.ThrowExceptionForHR(dev.Activate(ref iid, 23, IntPtr.Zero, out obj));
        return (IAudioEndpointVolume)obj;
    }

    public static void GetVolumeState(out int volume, out bool muted) {
        IMMDeviceEnumerator enumerator = null;
        IMMDevice dev = null;
        IAudioEndpointVolume ep = null;
        try {
            ep = GetEndpoint(out enumerator, out dev);
            float level;
            Marshal.ThrowExceptionForHR(ep.GetMasterVolumeLevelScalar(out level));
            Marshal.ThrowExceptionForHR(ep.GetMute(out muted));
            volume = (int)Math.Round(Math.Max(0f, Math.Min(1f, level)) * 100f);
        } finally {
            if (ep != null) Marshal.ReleaseComObject(ep);
            if (dev != null) Marshal.ReleaseComObject(dev);
            if (enumerator != null) Marshal.ReleaseComObject(enumerator);
        }
    }

    public static void SetVolume(int percent) {
        IMMDeviceEnumerator enumerator = null;
        IMMDevice dev = null;
        IAudioEndpointVolume ep = null;
        try {
            ep = GetEndpoint(out enumerator, out dev);
            float clamped = Math.Max(0, Math.Min(100, percent)) / 100f;
            Guid ctx = Guid.Empty;
            Marshal.ThrowExceptionForHR(ep.SetMasterVolumeLevelScalar(clamped, ref ctx));
            if (percent > 0) {
                bool muted;
                if (ep.GetMute(out muted) == 0 && muted) {
                    ep.SetMute(false, ref ctx);
                }
            }
        } finally {
            if (ep != null) Marshal.ReleaseComObject(ep);
            if (dev != null) Marshal.ReleaseComObject(dev);
            if (enumerator != null) Marshal.ReleaseComObject(enumerator);
        }
    }

    public static void ToggleMute() {
        IMMDeviceEnumerator enumerator = null;
        IMMDevice dev = null;
        IAudioEndpointVolume ep = null;
        try {
            ep = GetEndpoint(out enumerator, out dev);
            bool muted;
            Marshal.ThrowExceptionForHR(ep.GetMute(out muted));
            Guid ctx = Guid.Empty;
            Marshal.ThrowExceptionForHR(ep.SetMute(!muted, ref ctx));
        } finally {
            if (ep != null) Marshal.ReleaseComObject(ep);
            if (dev != null) Marshal.ReleaseComObject(dev);
            if (enumerator != null) Marshal.ReleaseComObject(enumerator);
        }
    }
}

public sealed class PulseStdinPump {
    private readonly ConcurrentQueue<string> _queue = new ConcurrentQueue<string>();
    private readonly AutoResetEvent _signal = new AutoResetEvent(false);
    public volatile bool Eof = false;

    public void Start() {
        var t = new Thread(() => {
            try {
                string line;
                while ((line = Console.In.ReadLine()) != null) {
                    _queue.Enqueue(line);
                    _signal.Set();
                }
            } catch {}
            Eof = true;
            _signal.Set();
        });
        t.IsBackground = true;
        t.Start();
    }

    public bool Wait(int ms) { return _signal.WaitOne(ms); }
    public bool TryDequeue(out string line) { return _queue.TryDequeue(out line); }
}
"@

function Write-Json($payload) {
  $json = $payload | ConvertTo-Json -Compress -Depth 4
  [Console]::Out.WriteLine($json)
  [Console]::Out.Flush()
}

$hasSmtc = $false
$asTaskGeneric = $null
try {
  [void][Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'
  })[0]
  $hasSmtc = $null -ne $asTaskGeneric
} catch {
  $hasSmtc = $false
}

function Await-WinRT($op, [Type]$resultType) {
  $task = $asTaskGeneric.MakeGenericMethod($resultType).Invoke($null, @($op))
  if (-not $task.Wait(2500)) {
    throw 'WinRT timeout'
  }
  return $task.Result
}

$smtcMgr = $null
function Get-SmtcSession {
  if (-not $hasSmtc) { return $null }
  try {
    if ($null -eq $script:smtcMgr) {
      $script:smtcMgr = Await-WinRT ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
    }
    return $script:smtcMgr.GetCurrentSession()
  } catch {
    $script:smtcMgr = $null
    return $null
  }
}

function Read-MediaState {
  $vol = 100
  $muted = $false
  try {
    [PulseMediaNative]::GetVolumeState([ref]$vol, [ref]$muted)
  } catch {}

  $playing = $false
  $hasSession = $false
  $title = ''
  $artist = ''
  $positionSec = 0.0
  $durationSec = 0.0

  $session = Get-SmtcSession
  if ($null -ne $session) {
    $hasSession = $true
    try {
      $pb = $session.GetPlaybackInfo()
      if ($null -ne $pb) {
        $playing = ("$($pb.PlaybackStatus)" -eq 'Playing')
      }
    } catch {}
    try {
      $props = Await-WinRT ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
      if ($null -ne $props) {
        if ($null -ne $props.Title) { $title = "$($props.Title)".Trim() }
        if ($null -ne $props.Artist) { $artist = "$($props.Artist)".Trim() }
      }
    } catch {}
    try {
      $tl = $session.GetTimelineProperties()
      if ($null -ne $tl) {
        $endSec = [Math]::Max(0.0, $tl.EndTime.TotalSeconds)
        $posSec = [Math]::Max(0.0, $tl.Position.TotalSeconds)
        if ($playing -and $endSec -gt 0.0 -and $tl.LastUpdatedTime.Year -gt 2000) {
          $elapsed = ([DateTimeOffset]::UtcNow - $tl.LastUpdatedTime).TotalSeconds
          if ($elapsed -gt 0.0 -and $elapsed -lt 86400.0) {
            $posSec += $elapsed
          }
        }
        if ($endSec -gt 0.0) {
          $posSec = [Math]::Min($endSec, $posSec)
        }
        $positionSec = [Math]::Round($posSec, 1)
        $durationSec = [Math]::Round($endSec, 1)
      }
    } catch {}
  }

  return @{
    type = 'state'
    supported = $true
    volume = [int]$vol
    muted = [bool]$muted
    playing = [bool]$playing
    hasSession = [bool]$hasSession
    title = $title
    artist = $artist
    positionSec = $positionSec
    durationSec = $durationSec
  }
}

function Invoke-MediaCommand([string]$cmd) {
  if ($cmd.StartsWith('SET_VOLUME:')) {
    $val = 100
    if ([int]::TryParse($cmd.Substring(11), [ref]$val)) {
      try { [PulseMediaNative]::SetVolume($val) } catch {}
    }
    return
  }
  if ($cmd -eq 'TOGGLE_MUTE') {
    try { [PulseMediaNative]::ToggleMute() } catch {}
    return
  }

  $session = Get-SmtcSession
  if ($cmd.StartsWith('SEEK:')) {
    $sec = 0.0
    if ($null -ne $session -and [double]::TryParse($cmd.Substring(5), [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$sec)) {
      try {
        $ticks = [int64]([Math]::Max(0.0, $sec) * 10000000.0)
        [void](Await-WinRT ($session.TryChangePlaybackPositionAsync($ticks)) ([bool]))
      } catch {}
    }
    return
  }
  switch ($cmd) {
    'PLAY_PAUSE' {
      $handled = $false
      if ($null -ne $session) {
        try { $handled = [bool](Await-WinRT ($session.TryTogglePlayPauseAsync()) ([bool])) } catch {}
      }
      if (-not $handled) { [PulseMediaNative]::SendMediaKey(0xB3) }
    }
    'NEXT' {
      $handled = $false
      if ($null -ne $session) {
        try { $handled = [bool](Await-WinRT ($session.TrySkipNextAsync()) ([bool])) } catch {}
      }
      if (-not $handled) { [PulseMediaNative]::SendMediaKey(0xB0) }
    }
    'PREVIOUS' {
      $handled = $false
      if ($null -ne $session) {
        try { $handled = [bool](Await-WinRT ($session.TrySkipPreviousAsync()) ([bool])) } catch {}
      }
      if (-not $handled) { [PulseMediaNative]::SendMediaKey(0xB1) }
    }
    'FOCUS_SOURCE' {
      if ($null -eq $session) { break }
      $aumid = ''
      try { $aumid = "$($session.SourceAppUserModelId)".Trim() } catch {}
      if (-not $aumid) { break }
      $trackTitle = ''
      try {
        $props = Await-WinRT ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
        if ($null -ne $props -and $props.Title) {
          $trackTitle = "$($props.Title)".Trim()
        }
      } catch {}
      $focused = $false
      if (-not $aumid.Contains('!')) {
        $procName = [System.IO.Path]::GetFileNameWithoutExtension($aumid)
        if ($procName) {
          try {
            $procs = @(Get-Process -Name $procName -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 })
            if ($procs.Count -gt 0) {
              if ($trackTitle) {
                $titleMatch = $procs | Where-Object {
                  $_.MainWindowTitle -and $_.MainWindowTitle.IndexOf($trackTitle, [System.StringComparison]::OrdinalIgnoreCase) -ge 0
                } | Select-Object -First 1
                if ($null -ne $titleMatch) {
                  [PulseMediaNative]::FocusWindow($titleMatch.MainWindowHandle)
                  $focused = $true
                }
              }
              if (-not $focused -and $trackTitle) {
                try {
                  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes -ErrorAction Stop
                  $tabCond = New-Object System.Windows.Automation.PropertyCondition(
                    [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
                    [System.Windows.Automation.ControlType]::TabItem
                  )
                  foreach ($p in $procs) {
                    $root = [System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
                    if ($null -eq $root) { continue }
                    $tabs = $root.FindAll([System.Windows.Automation.TreeScope]::Subtree, $tabCond)
                    foreach ($tab in $tabs) {
                      $tabName = ''
                      try { $tabName = "$($tab.Current.Name)" } catch {}
                      if ($tabName -and $tabName.IndexOf($trackTitle, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
                        [PulseMediaNative]::FocusWindow($p.MainWindowHandle)
                        $selObj = $null
                        if ($tab.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$selObj)) {
                          $selObj.Select()
                        } else {
                          $invObj = $null
                          if ($tab.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$invObj)) {
                            $invObj.Invoke()
                          }
                        }
                        $focused = $true
                        break
                      }
                    }
                    if ($focused) { break }
                  }
                } catch {}
              }
              if (-not $focused) {
                [PulseMediaNative]::FocusWindow($procs[0].MainWindowHandle)
                $focused = $true
              }
            }
          } catch {}
        }
      }
      if (-not $focused) {
        try {
          Start-Process -FilePath 'explorer.exe' -ArgumentList "shell:AppsFolder\\$aumid" | Out-Null
        } catch {}
      }
    }
  }
}

$pump = New-Object PulseStdinPump
$pump.Start()

$lastEmit = ''
while (-not $pump.Eof) {
  $hadCmd = $false
  $cmdLine = $null
  while ($pump.TryDequeue([ref]$cmdLine)) {
    if (-not [string]::IsNullOrWhiteSpace($cmdLine)) {
      Invoke-MediaCommand $cmdLine.Trim()
      $hadCmd = $true
    }
  }
  if ($hadCmd) {
    Start-Sleep -Milliseconds 35
  }

  $state = Read-MediaState
  $posBucket = [int][Math]::Floor($state.positionSec)
  $sig = "$($state.volume)|$($state.muted)|$($state.playing)|$($state.hasSession)|$($state.title)|$($state.artist)|$posBucket|$($state.durationSec)"
  if ($hadCmd -or $sig -ne $lastEmit) {
    $lastEmit = $sig
    Write-Json $state
  }

  [void]$pump.Wait(1200)
}
`
}

function normalizeState(raw: Record<string, unknown>): MediaState {
  const volume =
    typeof raw.volume === 'number' && Number.isFinite(raw.volume)
      ? Math.min(100, Math.max(0, Math.round(raw.volume)))
      : currentState.volume
  const durationSec =
    typeof raw.durationSec === 'number' && Number.isFinite(raw.durationSec)
      ? Math.max(0, raw.durationSec)
      : 0
  const positionSec =
    typeof raw.positionSec === 'number' && Number.isFinite(raw.positionSec)
      ? Math.max(0, durationSec > 0 ? Math.min(durationSec, raw.positionSec) : raw.positionSec)
      : 0
  return {
    supported: process.platform === 'win32',
    volume,
    muted: typeof raw.muted === 'boolean' ? raw.muted : currentState.muted,
    playing: typeof raw.playing === 'boolean' ? raw.playing : currentState.playing,
    hasSession: typeof raw.hasSession === 'boolean' ? raw.hasSession : currentState.hasSession,
    title: typeof raw.title === 'string' ? raw.title.trim().slice(0, 140) : '',
    artist: typeof raw.artist === 'string' ? raw.artist.trim().slice(0, 100) : '',
    positionSec,
    durationSec,
    updatedAtMs: Date.now()
  }
}

function emitState(next: MediaState): void {
  currentState = next
  const key = JSON.stringify(next)
  if (key === lastSnapshotKey) return
  lastSnapshotKey = key
  broadcastToOverlayWindows('media:update', next)
}

let workerScriptPath: string | null = null

function getWorkerScriptPath(): string {
  if (!workerScriptPath) {
    workerScriptPath = join(tmpdir(), `pulse-overlay-media-worker-${process.pid}.ps1`)
  }
  writeFileSync(workerScriptPath, `\uFEFF${buildMediaWorkerScript()}`, 'utf8')
  return workerScriptPath
}

function ensureWorker(): ChildProcessWithoutNullStreams | null {
  if (process.platform !== 'win32' || disposed) return null
  if (worker && !worker.killed) return worker

  let child: ChildProcessWithoutNullStreams
  try {
    const scriptPath = getWorkerScriptPath()
    child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
      { windowsHide: true }
    )
  } catch (error) {
    console.warn('[media] Failed to spawn PowerShell media worker:', error)
    return null
  }

  worker = child
  const rl = createInterface({ input: child.stdout })
  rl.on('line', (line) => {
    const trimmed = line.trim()
    if (!trimmed) return
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>
      if (parsed.type === 'state') {
        emitState(normalizeState(parsed))
      }
    } catch {
      // Ignore partial/non-JSON output.
    }
  })

  child.stderr.on('data', (chunk: Buffer) => {
    const text = chunk.toString('utf8').trim()
    if (text) console.warn('[media] worker stderr:', text)
  })

  child.on('close', () => {
    rl.close()
    if (worker === child) {
      worker = null
    }
    if (!disposed) {
      if (restartTimer) clearTimeout(restartTimer)
      restartTimer = setTimeout(() => {
        restartTimer = null
        ensureWorker()
      }, 4000)
    }
  })

  return child
}

function sendWorkerCommand(line: string): void {
  const active = ensureWorker()
  if (!active || !active.stdin.writable) return
  try {
    active.stdin.write(`${line}\n`)
  } catch (error) {
    console.warn('[media] Failed to write command:', error)
  }
}

export function getMediaState(): MediaState {
  ensureWorker()
  return { ...currentState }
}

export function runMediaAction(action: MediaAction): MediaState {
  if (process.platform !== 'win32') return { ...DEFAULT_MEDIA_STATE, supported: false }
  const map: Record<MediaAction, string> = {
    playPause: 'PLAY_PAUSE',
    next: 'NEXT',
    previous: 'PREVIOUS',
    toggleMute: 'TOGGLE_MUTE'
  }
  if (action === 'toggleMute') {
    emitState({ ...currentState, muted: !currentState.muted })
  } else if (action === 'playPause') {
    emitState({ ...currentState, playing: !currentState.playing, updatedAtMs: Date.now() })
  }
  sendWorkerCommand(map[action])
  return { ...currentState }
}

export function setMediaVolume(volume: number): MediaState {
  if (process.platform !== 'win32') return { ...DEFAULT_MEDIA_STATE, supported: false }
  const clamped = Math.min(100, Math.max(0, Math.round(volume)))
  emitState({
    ...currentState,
    volume: clamped,
    muted: clamped > 0 ? false : currentState.muted
  })
  sendWorkerCommand(`SET_VOLUME:${clamped}`)
  return { ...currentState }
}

export function seekMedia(positionSec: number): MediaState {
  if (process.platform !== 'win32') return { ...DEFAULT_MEDIA_STATE, supported: false }
  const clamped =
    currentState.durationSec > 0
      ? Math.min(currentState.durationSec, Math.max(0, positionSec))
      : Math.max(0, positionSec)
  emitState({
    ...currentState,
    positionSec: clamped,
    updatedAtMs: Date.now()
  })
  sendWorkerCommand(`SEEK:${clamped.toFixed(1)}`)
  return { ...currentState }
}

export function focusMediaSource(): void {
  if (process.platform !== 'win32') return
  sendWorkerCommand('FOCUS_SOURCE')
}

export function disposeMediaController(): void {
  disposed = true
  if (restartTimer) {
    clearTimeout(restartTimer)
    restartTimer = null
  }
  if (worker) {
    const active = worker
    worker = null
    try {
      active.stdin.end()
    } catch {
      // Ignore stdin close errors.
    }
    try {
      active.kill()
    } catch {
      // Ignore process termination errors.
    }
  }
  if (workerScriptPath) {
    try {
      unlinkSync(workerScriptPath)
    } catch {
      // Ignore temp file cleanup errors.
    }
    workerScriptPath = null
  }
}
