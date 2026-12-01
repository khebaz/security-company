@echo off
rem ngrok tunnel -> local :3100 (run hidden via ngrok-hidden.vbs)
cd /d "C:\Users\bedbe\Desktop\port-sahara-security\site"
"C:\Users\bedbe\Desktop\port-sahara-security\site\tools\ngrok3\ngrok.exe" http 3100
