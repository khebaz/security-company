' Start the watchdog with no visible window at all (used at logon).
Set fso = CreateObject("Scripting.FileSystemObject")
Dim ops
ops = fso.GetParentFolderName(WScript.ScriptFullName)
CreateObject("WScript.Shell").Run "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & ops & "\watchdog.ps1""", 0, False
