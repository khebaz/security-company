@echo off
rem Start this repo's production server on :3100 using the standalone output.
rem Next 16 with `output: 'standalone'` refuses `next start`, so run the
rem generated server directly. Build only when no build exists.
rem
rem The standalone build does NOT include client assets: Next expects the
rem operator to copy `.next/static` and `public` into the standalone folder.
rem Missing assets serve 404 and the portal renders unstyled/non-interactive,
rem so refresh them on every start (cheap, and keeps them in sync with the
rem build the server is actually running).
cd /d "%~dp0.."
if not exist ".next\standalone\server.js" (
  call npm run build || exit /b 1
)
if exist ".next\static" (
  if exist ".next\standalone\.next\static" rmdir /s /q ".next\standalone\.next\static"
  xcopy /E /I /Y /Q ".next\static" ".next\standalone\.next\static" >nul
)
if exist "public" (
  xcopy /E /I /Y /Q "public" ".next\standalone\public" >nul
)
set PORT=3100
set HOSTNAME=0.0.0.0
rem Live data lives outside the build output so `next build` cannot delete it.
rem The standalone server chdirs into `.next/standalone`, so this resolves to
rem <repo>\data-live.
set DATA_DIR=..\..\data-live
node ".next\standalone\server.js"
