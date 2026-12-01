' Starts this repo's Cloudflare quick tunnel to the local site with no visible window.
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
Dim ops
ops = fso.GetParentFolderName(WScript.ScriptFullName)
shell.Run "cmd /c """ & ops & "\cloudflared-now.cmd""", 0, False
