@echo off
rem Start this repo's production server on :3100 using the standalone output.
rem Next 16 with `output: 'standalone'` refuses `next start`, so run the
rem generated server directly. Build only when no build exists.
cd /d "%~dp0.."
if not exist ".next\standalone\server.js" (
  call npm run build || exit /b 1
)
set PORT=3100
set HOSTNAME=0.0.0.0
node ".next\standalone\server.js"
