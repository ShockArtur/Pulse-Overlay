$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) {
  $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe'
}
if (-not (Test-Path $csc)) {
  throw 'Не найден csc.exe (.NET Framework 4.x).'
}

$source = Join-Path $root 'launchers\PulseOverlayLauncher.cs'
$output = Join-Path $root 'launchers\Pulse Overlay Launcher.exe'
$icon = Join-Path $root 'build\icon.ico'

& $csc /nologo /target:winexe /platform:anycpu /optimize+ "/win32icon:$icon" "/out:$output" $source
if ($LASTEXITCODE -ne 0) {
  throw "csc.exe завершился с кодом $LASTEXITCODE"
}

Write-Host "Launcher built: $output"
