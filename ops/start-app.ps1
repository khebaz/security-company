# Start this repo's production server on :3100 WITHOUT rebuilding.
# Use after `npm run build` when you only need a quick restart.
# Never touches cloudflared, so the current tunnel link keeps working.
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo
if (-not (Test-Path (Join-Path $repo '.next\BUILD_ID'))) {
  throw 'No production build found. Run: npm run build'
}
New-Item -ItemType Directory -Force -Path (Join-Path $repo 'logs') | Out-Null
$node = (Get-Command node).Source
# Live data is in <repo>\data-live. `next start` keeps CWD at the repo root,
# so DATA_DIR must be relative to here (unlike the standalone server scripts,
# which chdir into .next/standalone and need ..\..\data-live).
# Without this, the app silently falls back to the stale default `data` store:
# no platform_admins, no subscriptions, and platform sign-in returns 401.
$line = 'set DATA_DIR=data-live&& "' + $node + '" "node_modules\next\dist\bin\next" start -p 3100 > "logs\server.out.log" 2>&1'
Start-Process -FilePath 'cmd.exe' -WindowStyle Hidden -WorkingDirectory $repo -ArgumentList '/c', $line
Write-Output 'started next start on :3100'
