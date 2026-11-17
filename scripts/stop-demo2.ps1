$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$recordPath = Join-Path $projectRoot 'frontend\artifacts\demo2\processes.json'
if (!(Test-Path -LiteralPath $recordPath)) { Write-Output 'No Demo 2.0 process record.'; exit 0 }
$record = Get-Content -LiteralPath $recordPath -Raw | ConvertFrom-Json
$processes = @(Get-CimInstance Win32_Process)
function Stop-OwnedTree($target) {
    foreach ($child in @($processes | Where-Object {
        $_.ParentProcessId -eq $target.ProcessId -and $_.CreationDate -ge $target.CreationDate -and $_.Name -match '^(node|python|pythonw)\.exe$'
    })) { Stop-OwnedTree $child }
    $currentProcess = Get-CimInstance Win32_Process -Filter "ProcessId=$($target.ProcessId)" -ErrorAction SilentlyContinue
    if ($currentProcess -and $currentProcess.CreationDate -eq $target.CreationDate) {
        Stop-Process -Id $target.ProcessId -ErrorAction SilentlyContinue
        Write-Output "Stopped Demo 2.0 PID $($target.ProcessId)."
    }
}
$pythonPath = Join-Path $projectRoot 'backend\.venv\Scripts\python.exe'
$nextPath = Join-Path $projectRoot 'frontend\node_modules\next\dist\bin\next'
foreach ($entry in @(@{ id = $record.backend_pid; path = $pythonPath; port = $record.backend_port }, @{ id = $record.frontend_pid; path = $nextPath; port = $record.frontend_port })) {
    $target = $processes | Where-Object { $_.ProcessId -eq $entry.id }
    $launchTime = [DateTimeOffset]::Parse($record.started_at).UtcDateTime
    if ($target -and $target.CommandLine -like ('*' + $entry.path + '*') -and $target.CommandLine -match ('--port\s+' + $entry.port + '(\s|$)') -and [Math]::Abs(($target.CreationDate.ToUniversalTime() - $launchTime).TotalSeconds) -lt 30) {
        Stop-OwnedTree $target
    }
}
Write-Output 'Demo 2.0 sessions and logs are retained.'
