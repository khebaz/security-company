' Starts the watchdog with no visible window at all (used at logon).
CreateObject("WScript.Shell").Run "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""C:\Users\bedbe\Desktop\port-sahara-security\site\ops\watchdog.ps1""", 0, False
