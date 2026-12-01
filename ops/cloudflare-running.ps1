# Prints "yes" when a cloudflared tunnel for :3100 is already running,
# otherwise "no". Only our own site tunnel counts — other cloudflared
# tunnels on the machine are ignored.
$ErrorActionPreference = 'SilentlyContinue'

$c = Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" |
  Where-Object { $_.CommandLine -and $_.CommandLine -match 'tunnel' -and $_.CommandLine -match '3100' }

if ($c) { 'yes' } else { 'no' }
