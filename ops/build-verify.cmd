@echo off
rem Detached verify build: writes to .next-verify so the live .next stays intact.
cd /d "%~dp0.."
set NEXT_DIST_DIR=.next-verify
call npm run build > "logs\build-platform.log" 2>&1
echo %errorlevel% > "logs\build-platform.exit"
