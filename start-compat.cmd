@echo off
setlocal
set "ELECTRON_RUN_AS_NODE="
set "ELECTRON_ENABLE_LOGGING=1"
cd /d "%~dp0"

if not exist "dist\win-unpacked\Pulse Overlay.exe" (
  echo Build not found. Run: npm run pack
  pause
  exit /b 1
)

echo Compatibility mode: --no-sandbox --disable-gpu
echo Use this only in restricted/VDI sessions where Chromium sandbox fails.
echo Log: %TEMP%\pulse-overlay.log
echo.
"dist\win-unpacked\Pulse Overlay.exe" --no-sandbox --disable-gpu --enable-logging --log-file="%TEMP%\pulse-overlay.log"
echo.
echo Exit code: %ERRORLEVEL%
echo Log: %TEMP%\pulse-overlay.log
pause
