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
$line = '"' + $node + '" "node_modules\next\dist\bin\next" start -p 3100 > "logs\server.out.log" 2>&1'
Start-Process -FilePath 'cmd.exe' -WindowStyle Hidden -WorkingDirectory $repo -ArgumentList '/c', $line
Write-Output 'started next start on :3100'
