@echo off
rem Cloudflare quick tunnel -> local :3100.
rem No account, no token: every start generates a NEW random
rem https://<words>.trycloudflare.com link. The log is reset first so the
rem link helper always reports the link belonging to THIS run.
cd /d "%~dp0.."
if exist "tools\cloudflared.log" del "tools\cloudflared.log" >nul 2>nul
"tools\cloudflared.exe" tunnel --url http://127.0.0.1:3100 --no-autoupdate --protocol http2 --logfile "tools\cloudflared.log"
