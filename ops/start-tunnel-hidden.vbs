' Start the Cloudflare quick tunnel to the app on :3100, no window.
' Does not rebuild or restart Next.
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
Dim ops, repo
ops = fso.GetParentFolderName(WScript.ScriptFullName)
repo = fso.GetParentFolderName(ops)
shell.Run "cmd /c cd /d """ & repo & """ && tools\cloudflared.exe tunnel --url http://127.0.0.1:3100 --logfile tools\cloudflared.log --loglevel info >> ""logs\tunnel.out.log"" 2>&1", 0, False
