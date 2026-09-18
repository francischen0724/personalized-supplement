$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$recordPath = Join-Path $projectRoot 'frontend\artifacts\processes.json'
if (!(Test-Path -LiteralPath $recordPath)) { Write-Output 'No recorded demo processes.'; exit 0 }
$record = Get-Content -LiteralPath $recordPath -Raw | ConvertFrom-Json
$targets = @(
    @{ Id = $record.frontend_pid; Marker = (Join-Path $projectRoot 'frontend\node_modules\next\dist\bin\next') },
    @{ Id = $record.backend_pid; Marker = (Join-Path $projectRoot 'backend\.venv\Scripts\python.exe') }
)
foreach ($target in $targets) {
    $process = Get-CimInstance Win32_Process -Filter "ProcessId=$($target.Id)" -ErrorAction SilentlyContinue
    if (!$process) { continue }
    if (!$process.CommandLine -or $process.CommandLine.IndexOf($target.Marker, [StringComparison]::OrdinalIgnoreCase) -lt 0) {
        Write-Warning "PID $($target.Id) no longer matches this project's demo; left running."
        continue
    }
    # Next dev may own a child Node server. Only stop children running this installed Next package.
    $children = Get-CimInstance Win32_Process -Filter "ParentProcessId=$($target.Id)" -ErrorAction SilentlyContinue
    foreach ($child in $children) {
        $nextDirectory = Join-Path $projectRoot 'frontend\node_modules\'
        if ($child.CommandLine -and $child.CommandLine.IndexOf($nextDirectory, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and $child.CommandLine.Contains('next')) { Stop-Process -Id $child.ProcessId -ErrorAction SilentlyContinue }
    }
    Stop-Process -Id $target.Id -ErrorAction SilentlyContinue
    Write-Output "Stopped demo PID $($target.Id)."
}
Write-Output 'Saved sessions and logs are retained.'
