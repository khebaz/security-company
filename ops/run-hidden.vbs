' Run a helper .cmd fully detached (no window), surviving the agent session.
' Usage: wscript run-hidden.vbs <relative-cmd-path>
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
If WScript.Arguments.Count < 1 Then WScript.Quit 1
Dim ops, repo, target
ops = fso.GetParentFolderName(WScript.ScriptFullName)
repo = fso.GetParentFolderName(ops)
target = repo & "\" & WScript.Arguments(0)
shell.Run "cmd /c """"" & target & """""", 0, False
