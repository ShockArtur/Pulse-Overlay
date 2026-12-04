@echo off
setlocal
set "ELECTRON_RUN_AS_NODE="
cd /d "%~dp0"

if not exist "Pulse Overlay.exe" (
  echo Pulse Overlay.exe was not found next to this launcher.
  pause
  exit /b 1
)

start "" "Pulse Overlay.exe" --no-sandbox --disable-gpu
