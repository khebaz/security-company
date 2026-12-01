' Starts this repo's production server with no visible window at all.
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
Dim ops
ops = fso.GetParentFolderName(WScript.ScriptFullName)
shell.Run "cmd /c """ & ops & "\serve-now.cmd""", 0, False
