@echo off
rem Detached production build into default .next using webpack (more stable
rem than Turbopack's PostCSS worker on low-memory machines).
cd /d "%~dp0.."
if exist "logs\build-webpack.exit" del "logs\build-webpack.exit" >nul 2>nul
call npm run build -- --webpack > "logs\build-webpack.log" 2>&1
echo %errorlevel% > "logs\build-webpack.exit"
