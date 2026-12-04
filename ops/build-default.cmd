@echo off
rem Detached production build into the default .next directory.
cd /d "%~dp0.."
if exist "logs\build-default.exit" del "logs\build-default.exit" >nul 2>nul
call npm run build > "logs\build-default.log" 2>&1
echo %errorlevel% > "logs\build-default.exit"
