@echo off
rem Start this repo's production server on :3100.
rem Build first so restarting does not keep serving a stale .next directory.
cd /d "%~dp0.."
call npm run build || exit /b 1
npm run start -- -p 3100
