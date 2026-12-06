# Stops the process that start.ps1 started, and the renderer / tunnel it spawned. Discord drops the presence when the connection closes.
# It only ever kills the PID in life-presence.pid, and only if that PID is still running this project's src\index.mjs.
$ErrorActionPreference = 'Stop'
$dataDir = if ($env:LIFE_PRESENCE_HOME) { $env:LIFE_PRESENCE_HOME } elseif ($env:APPDATA) { Join-Path $env:APPDATA 'life-presence' } else { Join-Path $HOME '.life-presence' }
$pidFile = Join-Path $dataDir 'life-presence.pid'
$entry = Join-Path $PSScriptRoot 'src\index.mjs'
if (-not (Test-Path $pidFile)) { Write-Output 'Not running (no PID file).'; exit 0 }
$target = [int](Get-Content $pidFile -Raw)
$proc = Get-CimInstance Win32_Process -Filter "ProcessId = $target" -ErrorAction SilentlyContinue
if ($proc -and $proc.CommandLine -like "*$entry*") {
    & taskkill.exe /PID $target /T /F | Out-Null   # /T: also the render-set and cloudflared children
    Write-Output "Stopped (PID $target)."
} else {
    Write-Output "PID $target is not this project's process (already stopped). Nothing killed."
}
Move-Item -Force -Path $pidFile -Destination "$pidFile.stopped"
