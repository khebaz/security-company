' Starts the ngrok tunnel to the local site with no visible window.
CreateObject("WScript.Shell").Run """C:\Users\bedbe\Desktop\port-sahara-security\site\tools\ngrok3\ngrok.exe"" http 3100 --log ""C:\Users\bedbe\Desktop\port-sahara-security\site\tools\ngrok3\ngrok.log"" --log-format logfmt", 0, False
