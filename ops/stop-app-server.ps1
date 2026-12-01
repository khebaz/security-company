param([int]$Port = 3100)
$ErrorActionPreference = 'SilentlyContinue'

# Kill only the Next app listening on this port. Never kill cloudflared.
$ids = @()
try {
  $ids = netstat -ano |
    Where-Object { $_ -match 'LISTENING' -and $_ -match (":$Port\s") } |
    ForEach-Object { ($_ -split '\s+')[-1] } |
    Sort-Object -Unique
} catch {}

foreach ($id in $ids) {
  $n = 0
  if (-not [int]::TryParse($id, [ref]$n)) { continue }
  $p = Get-CimInstance Win32_Process -Filter "ProcessId=$n"
  if (-not $p) { continue }
  $cmd = [string]$p.CommandLine
  $name = [string]$p.Name
  $isNextStart = $cmd -match 'next' -and $cmd -match 'start'
  $isStandalone = $cmd -match 'standalone[\\/]server\.js'
  if ($name -eq 'node.exe' -and ($isNextStart -or $isStandalone)) {
    Stop-Process -Id $n -Force
  }
}
