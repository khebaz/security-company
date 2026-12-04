' Start the production server on :3100 with no window, no rebuild.
' Use after `npm run build`. Does not touch cloudflared.
'
' The app is built with `output: 'standalone'`, so Next 16 refuses plain
' `next start`. The standalone server is started from the repository root so
' `process.cwd()` (and therefore data/store.json) stays the same.
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
Dim ops, repo
ops = fso.GetParentFolderName(WScript.ScriptFullName)
repo = fso.GetParentFolderName(ops)
shell.Run "cmd /c cd /d """ & repo & """ && set PORT=3100&& set HOSTNAME=0.0.0.0&& set DATA_DIR=..\..\data-live&& node "".next\standalone\server.js"" >> ""logs\server.out.log"" 2>&1", 0, False
