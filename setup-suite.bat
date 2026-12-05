@echo off
setlocal EnableExtensions EnableDelayedExpansion
color 0B
title Port Sahara Security - one-click setup

REM ============================================================
REM  PORT SAHARA SECURITY - BOOTSTRAP, REBUILD & RUN
REM
REM  Double-click production mode:
REM    - Checks/installs Node.js
REM    - Installs missing npm dependencies
REM    - Downloads Cloudflared if missing
REM    - STOPS ONLY an existing next start app on :3100 (not Cloudflared)
REM    - ALWAYS runs the webpack production build before starting
REM      (Turbopack builds are not supported by this Next 16 setup)
REM    - Starts server on :3100
REM    - Reuses existing Cloudflare tunnel, or starts one
REM    - Saves public URL to urls.txt / ops\current-url.txt
REM
REM  Usage:
REM    setup-suite.bat       = Production rebuild + restart
REM    setup-suite.bat dev   = Development mode (no production build)
REM ============================================================

set "ROOT=%~dp0"
set "PORT=3100"
set "CF=%ROOT%tools\cloudflared.exe"
set "CFLOG=%ROOT%tools\cloudflared.log"
set "DEVMODE=0"

if /i "%~1"=="dev" set "DEVMODE=1"

echo(
echo ============================================================
echo  PORT SAHARA SECURITY - ONE CLICK SETUP
echo  %date% %time:~0,8%
echo ============================================================

cd /d "%ROOT%" || (
    echo [X] Project folder cannot be accessed.
    pause
    exit /b 1
)

REM ============================================================
REM STEP 1 - CHECK NODE.JS
REM ============================================================
echo(
echo [1/8] Checking Node.js...

where node >nul 2>nul
if errorlevel 1 (
    echo Node.js not found - installing...
    where winget >nul 2>nul
    if not errorlevel 1 (
        winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements --silent
    ) else (
        echo Downloading Node.js installer...
        curl.exe -L --fail -o "%TEMP%\node-lts.msi" https://nodejs.org/dist/v22.20.0/node-v22.20.0-x64.msi
        if errorlevel 1 (
            echo [X] Node.js download failed.
            pause
            exit /b 1
        )
        msiexec /i "%TEMP%\node-lts.msi" /qn /norestart
    )
    set "PATH=%PATH%;C:\Program Files\nodejs"
    where node >nul 2>nul
    if errorlevel 1 (
        echo [X] Node.js installation not detected.
        echo Restart Windows and run this file again.
        pause
        exit /b 1
    )
)

for /f "delims=" %%v in ('node -v') do echo Node.js %%v detected.

REM ============================================================
REM STEP 2 - CHECK NPM DEPENDENCIES
REM ============================================================
echo(
echo [2/8] Checking npm dependencies...

if not exist "node_modules\next\package.json" (
    echo Installing project dependencies...
    call npm install --no-audit --no-fund
    if errorlevel 1 (
        echo [X] npm installation failed.
        pause
        exit /b 1
    )
) else (
    echo Dependencies already installed.
)

REM ============================================================
REM STEP 3 - CHECK CLOUDFLARED
REM ============================================================
echo(
echo [3/8] Checking Cloudflared...

if not exist "%CF%" (
    echo Cloudflared not found - downloading...
    if not exist "tools" mkdir "tools"
    curl.exe -L --fail -o "%CF%" https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe
    if errorlevel 1 (
        echo [X] Cloudflared download failed.
        pause
        exit /b 1
    )
)

if not exist "%CF%" (
    echo [X] Cloudflared executable missing.
    pause
    exit /b 1
)
echo Cloudflared ready.

REM ============================================================
REM STEP 4 - STOP ONLY THE OLD APP ON THIS PORT
REM ============================================================
echo(
echo [4/8] Stopping old app server on port %PORT% (not Cloudflared)...
powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%ops\stop-app-server.ps1" -Port %PORT%
timeout /t 1 /nobreak >nul

REM ============================================================
REM STEP 5 - BUILD + START SERVER
REM ============================================================
echo(
echo [5/8] Starting server...

if "%DEVMODE%"=="1" (
    echo Development mode selected.
    powershell -NoProfile -Command "Start-Process -FilePath 'cmd.exe' -WindowStyle Minimized -ArgumentList '/k','cd /d ""%ROOT%"" && npm run dev -- -p %PORT%'"
) else (
    echo Production mode selected.
    echo Running webpack production build BEFORE npm run start...
    call npm run build -- --webpack
    if errorlevel 1 (
        echo [X] Website build failed. Server was not started.
        pause
        exit /b 1
    )

    if not exist "logs" mkdir "logs"
    powershell -NoProfile -Command "Start-Process -FilePath 'cmd.exe' -WindowStyle Minimized -ArgumentList '/c','cd /d ""%ROOT%"" && npm run start -- -p %PORT% > logs\server.log 2>&1'"
)

echo Waiting for server to start...
set /a TRIES=0

:wait_srv
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 'http://127.0.0.1:%PORT%/api/health' | Out-Null; exit 0 } catch { exit 1 }"
if not errorlevel 1 goto server_ready
set /a TRIES+=1
if !TRIES! geq 30 (
    echo [X] Server failed to start after 60 seconds.
    echo Check logs\server.log for errors.
    pause
    exit /b 1
)
timeout /t 2 /nobreak >nul
goto wait_srv

:server_ready
echo Server is responding successfully.

REM ============================================================
REM STEP 6 - CHECK AND START CLOUDFLARE TUNNEL
REM ============================================================
echo(
echo [6/8] Checking Cloudflare tunnel...
set "RUNNING="
for /f "delims=" %%c in ('powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%ops\cloudflare-running.ps1"') do set "RUNNING=%%c"

if /i "!RUNNING!"=="yes" (
    echo Existing Cloudflare tunnel detected - reusing it.
) else (
    echo Starting new Cloudflare Quick Tunnel...
    if exist "%CFLOG%" del "%CFLOG%" >nul 2>nul
    powershell -NoProfile -Command "$env:CF='%CF%'; $env:CFLOG='%CFLOG%'; Start-Process -FilePath $env:CF -ArgumentList @('tunnel','--url','http://127.0.0.1:%PORT%','--no-autoupdate','--logfile',$env:CFLOG) -WindowStyle Hidden"
)

REM ============================================================
REM STEP 7 - WAIT FOR PUBLIC URL
REM ============================================================
echo(
echo [7/8] Waiting for Cloudflare public link...
set "PUBLIC="
set /a TRIES=0

:wait_link
for /f "delims=" %%u in ('powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%ops\cloudflare-url.ps1"') do set "PUBLIC=%%u"
if not "!PUBLIC!"=="" goto tunnel_ready
set /a TRIES+=1
if !TRIES! geq 25 (
    echo [X] Cloudflare did not generate a public URL.
    echo Check: %CFLOG%
    pause
    exit /b 1
)
timeout /t 3 /nobreak >nul
goto wait_link

:tunnel_ready
echo(
echo Cloudflare tunnel is ready.
echo Public URL: !PUBLIC!

REM ============================================================
REM STEP 8 - OPEN BROWSER AND SAVE URL
REM ============================================================
echo(
echo [8/8] Opening browser...
start "" "!PUBLIC!"

echo Saving public link...
if not exist "logs" mkdir "logs"
if not exist "%ROOT%ops" mkdir "%ROOT%ops"

> "%ROOT%urls.txt" (
    echo PORT SAHARA SECURITY - SYSTEM LIVE
    echo Date: %date% %time:~0,8%
    echo.
    echo Public link: !PUBLIC!
    echo Local link: http://localhost:%PORT%
    echo Admin portal: !PUBLIC!/portal/login
    echo Guard portal: !PUBLIC!/guard
    echo.
    echo Server log: %ROOT%logs\server.log
    echo Tunnel log: %CFLOG%
    echo.
    echo NOTE:
    echo Cloudflare Quick Tunnel URLs may change when a new tunnel starts.
    echo Production mode always runs the webpack build before npm run start.
)

> "%ROOT%ops\current-url.txt" echo !PUBLIC!

echo(
echo ============================================================
echo  PORT SAHARA SECURITY - SYSTEM IS LIVE
echo ============================================================
echo.
echo Public link : !PUBLIC!
echo Local link  : http://localhost:%PORT%
echo Admin portal: !PUBLIC!/portal/login
echo Guard portal: !PUBLIC!/guard
echo.
echo Server log  : logs\server.log
echo Tunnel log  : tools\cloudflared.log
echo.
echo Public URL saved to:
echo urls.txt
echo ops\current-url.txt
echo.
echo App server was rebuilt/restarted. Cloudflared tunnel was reused, not stopped.
echo ============================================================

echo(
pause
exit /b 0
