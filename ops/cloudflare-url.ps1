# Reports the current Cloudflare quick-tunnel link for :3100.
# Quick tunnels get a NEW random URL on every start, so the link is read from
# the tunnel's own log (tools\cloudflared.log) and mirrored to
# ops\current-url.txt for anyone who needs it later.
#   - prints the URL and exits 0 when found
#   - exits 1 when the tunnel has not written its link yet
$ErrorActionPreference = 'SilentlyContinue'

$root = Split-Path -Parent $PSScriptRoot
$log  = Join-Path $root 'tools\cloudflared.log'
$out  = Join-Path $PSScriptRoot 'current-url.txt'

$url = ''
if (Test-Path $log) {
  $m = Select-String -Path $log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -AllMatches |
    ForEach-Object { $_.Matches.Value } |
    Select-Object -Last 1
  if ($m) { $url = [string]$m }
}

if (-not $url) { exit 1 }

Set-Content -Path $out -Value $url -Encoding ASCII
Write-Output $url
exit 0
