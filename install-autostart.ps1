# Registers a per-user scheduled task that runs start.ps1 at logon (hidden). Discord may start later: the daemon retries every 5 seconds.
# Usage: powershell -ExecutionPolicy Bypass -File install-autostart.ps1 [-Remove]
param([string]$TaskName = 'LifePresence', [switch]$Remove)
$ErrorActionPreference = 'Stop'
if ($Remove) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    Write-Output "Unregistered: $TaskName"
    exit 0
}
$start = Join-Path $PSScriptRoot 'start.ps1'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$start`"" -WorkingDirectory $PSScriptRoot
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'Discord Rich Presence: Playing Life (no user token)' -Force | Out-Null
Write-Output "Registered: $TaskName (runs at logon). Remove with -Remove."
