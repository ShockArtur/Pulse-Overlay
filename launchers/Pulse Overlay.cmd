@echo off
setlocal
set "ELECTRON_RUN_AS_NODE="
cd /d "%~dp0"

if exist "Pulse Overlay.exe" (
  start "" "Pulse Overlay.exe" --no-sandbox --disable-gpu
  exit /b 0
)

if exist "app\Pulse Overlay.exe" (
  cd /d "%~dp0app"
  start "" "Pulse Overlay.exe" --no-sandbox --disable-gpu
  exit /b 0
)

echo Pulse Overlay.exe was not found next to this launcher.
pause
exit /b 1
