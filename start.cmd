@echo off
setlocal
set "ELECTRON_RUN_AS_NODE="
cd /d "%~dp0"

if exist "dist\win-unpacked\Pulse Overlay.exe" (
  start "" "dist\win-unpacked\Pulse Overlay.exe" --no-sandbox --disable-gpu
  exit /b 0
)

echo Build not found. Starting dev mode...
call npm run dev
