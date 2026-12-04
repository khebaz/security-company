@echo off
rem Temporary: run the suite directly from source on :3100 while a clean
rem production build is prepared. Uses the live data directory.
cd /d "%~dp0.."
set PORT=3100
set HOSTNAME=0.0.0.0
set DATA_DIR=data-live
call npx next dev -p 3100 -H 0.0.0.0 > "logs\dev-live.log" 2>&1
