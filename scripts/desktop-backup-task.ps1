param(
  [string]$TaskName = 'PortSaharaBackup',
  [string]$BackupDir = 'D:\PortSaharaBackups',
  [int]$Keep = 30
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node -ErrorAction Stop).Source

$action = New-ScheduledTaskAction -Execute $node -Argument "scripts/backup.mjs" -WorkingDirectory $repo
$trigger = New-ScheduledTaskTrigger -Daily -At 2:00AM
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable:$false
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel LeastPrivilege

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null

Write-Host "Scheduled task '$TaskName' created."
Write-Host "Set env vars for the task/process as needed: BACKUP_DIR=$BackupDir BACKUP_KEEP=$Keep"
Write-Host "For offsite sync, point BACKUP_DIR at OneDrive/Google Drive/NAS or add an rclone step."