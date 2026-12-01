# Port Sahara production watchdog.
# Keeps the site server on :3100 alive across crashes and reboots, and keeps
# the Cloudflare quick tunnel alive:
#   - checks the :3100 server every 30 seconds; if down, starts the hidden
#     server (ops\serve-hidden.vbs)
#   - checks the Cloudflare tunnel every 30 seconds; if it died, starts it
#     hidden (ops\cloudflared-hidden.vbs). Quick tunnels generate a NEW random
#     https://<words>.trycloudflare.com link on every start, so the current
#     link is mirrored to ops\current-url.txt and changes when it restarts.
#   - only manages the cloudflared instance pointing at :3100 — other
#     cloudflared tunnels on the machine are left untouched
#   - never kills any other process (safe alongside MetaTrader etc.)
#   - appends a breadcrumb line to %TEMP%\opencode\wd-breadcrumbs.txt each
#     cycle (diagnosing only; a few hundred bytes per day)
$ErrorActionPreference = 'SilentlyContinue'
$root = Split-Path -Parent $PSScriptRoot
$log  = Join-Path $env:TEMP 'opencode\wd-breadcrumbs.txt'
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $log) | Out-Null
'ALIVE ' + (Get-Date -Format 'HH:mm:ss.fff') + ' ps=' + $PID | Add-Content -Path $log

$vbs     = Join-Path $PSScriptRoot 'serve-hidden.vbs'
$cfExe   = Join-Path $root 'tools\cloudflared.exe'
$cfVbs   = Join-Path $PSScriptRoot 'cloudflared-hidden.vbs'
$cfLog   = Join-Path $root 'tools\cloudflared.log'
$cfUrl   = Join-Path $PSScriptRoot 'current-url.txt'
$cfFails = 0

function Get-OurTunnel {
  Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine -match 'tunnel' -and $_.CommandLine -match '3100' }
}

while ($true) {
  $up = $false
  try {
    $c = New-Object System.Net.Sockets.TcpClient
    $c.Connect('127.0.0.1', 3100)
    if ($c.Connected) { $up = $true }
    $c.Close()
  } catch { $up = $false }
  if (-not $up) { wscript $vbs }

  $cf = Get-OurTunnel
  if ((Test-Path $cfExe) -and -not $cf) {
    try {
      wscript $cfVbs
      ("{0:HH:mm:ss} started-cloudflared" -f (Get-Date)) | Add-Content -Path $log
      Start-Sleep -Seconds 10
      $cf = Get-OurTunnel
    } catch {
      ("{0:HH:mm:ss} start-cloudflared-EXC {1}" -f (Get-Date), $_.Exception.Message) | Add-Content -Path $log
    }
  }

  # Mirror the tunnel's current public link (new one after every restart).
  $link = ''
  if ($cf -and (Test-Path $cfLog)) {
    $m = Select-String -Path $cfLog -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -AllMatches |
      ForEach-Object { $_.Matches.Value } | Select-Object -Last 1
    if ($m) {
      $link = [string]$m
      $prev = if (Test-Path $cfUrl) { (Get-Content $cfUrl -TotalCount 1) } else { '' }
      if ($link -ne $prev) {
        Set-Content -Path $cfUrl -Value $link -Encoding ASCII
        ("{0:HH:mm:ss} new-link {1}" -f (Get-Date), $link) | Add-Content -Path $log
      }
    }
  }

  # Health: a live process is not enough — Cloudflare can answer 1033 while the
  # tunnel is reconnecting. Probe the public link; after 3 bad cycles (~90s)
  # restart our tunnel, which mints a fresh link.
  if ($link) {
    $ok = $false
    try {
      $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 8 -Uri ($link + '/api/health')
      if ($r.StatusCode -eq 200) { $ok = $true }
    } catch { $ok = $false }
    if ($ok) { $cfFails = 0 }
    else {
      $cfFails++
      ("{0:HH:mm:ss} tunnel-health-fail {1}/3" -f (Get-Date), $cfFails) | Add-Content -Path $log
      if ($cfFails -ge 3 -and $cf) {
        try { Stop-Process -Id $cf.ProcessId -Force } catch { }
        $cfFails = 0
        ("{0:HH:mm:ss} restarted-cloudflared-after-health-fails" -f (Get-Date)) | Add-Content -Path $log
        Start-Sleep -Seconds 3
        wscript $cfVbs
        Start-Sleep -Seconds 10
        $cf = Get-OurTunnel
      }
    }
  }

  ("{0:HH:mm:ss} server={1} cloudflared={2} link={3}" -f (Get-Date), $up, ($null -ne $cf), $link) |
    Add-Content -Path $log

  Start-Sleep -Seconds 30
}
