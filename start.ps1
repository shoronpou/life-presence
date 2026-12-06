# Starts life-presence in the background (hidden window, log file, PID file). Safe to run twice.
# Data directory: $env:LIFE_PRESENCE_HOME, else %APPDATA%\life-presence.
# Logs: <data dir>\logs\life-presence.log (and .err.log).
$ErrorActionPreference = 'Stop'
$dataDir = if ($env:LIFE_PRESENCE_HOME) { $env:LIFE_PRESENCE_HOME } elseif ($env:APPDATA) { Join-Path $env:APPDATA 'life-presence' } else { Join-Path $HOME '.life-presence' }
$logDir = Join-Path $dataDir 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$pidFile = Join-Path $dataDir 'life-presence.pid'
$entry = Join-Path $PSScriptRoot 'src\index.mjs'

# Already running? Check the PID file, and that the PID still belongs to our script (PIDs get reused).
if (Test-Path $pidFile) {
    $old = [int](Get-Content $pidFile -Raw)
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId = $old" -ErrorAction SilentlyContinue
    if ($proc -and $proc.CommandLine -like "*$entry*") { Write-Output "Already running (PID $old)."; exit 0 }
}

$node = (Get-Command node -ErrorAction Stop).Source
$p = Start-Process -FilePath $node -ArgumentList "`"$entry`"" -WorkingDirectory $PSScriptRoot -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $logDir 'life-presence.log') -RedirectStandardError (Join-Path $logDir 'life-presence.err.log') -PassThru
Set-Content -Path $pidFile -Value $p.Id
Write-Output "Started (PID $($p.Id)). Log: $(Join-Path $logDir 'life-presence.log')"
