$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$pythonExe = Join-Path $projectRoot 'backend\.venv\Scripts\python.exe'
$nextScript = Join-Path $projectRoot 'frontend\node_modules\next\dist\bin\next'
# PID records can be stale. Match this installation, never kill by port alone.
$processes = @(Get-CimInstance Win32_Process)
$targets = @($processes | Where-Object {
    ($_.Name -eq 'node.exe' -and $_.CommandLine -match ('^"[^"]+"\s+"' + [regex]::Escape($nextScript) + '"\s+(start|dev)\b')) -or
    ($_.Name -match '^python(w)?\.exe$' -and $_.CommandLine -match ('^"?' + [regex]::Escape($pythonExe) + '"?\s+-m\s+uvicorn\s+app\.main:create_app\b'))
})
function Stop-DemoProcessTree($process) {
    foreach ($child in @($processes | Where-Object {
        $_.ParentProcessId -eq $process.ProcessId -and $_.CreationDate -ge $process.CreationDate -and $_.Name -match '^(node|python|pythonw)\.exe$'
    })) { Stop-DemoProcessTree $child }
    $current = Get-CimInstance Win32_Process -Filter "ProcessId=$($process.ProcessId)" -ErrorAction SilentlyContinue
    if ($current -and $current.CreationDate -eq $process.CreationDate) {
        Stop-Process -Id $process.ProcessId -ErrorAction SilentlyContinue
        Write-Output "Stopped demo PID $($process.ProcessId)."
    }
}
foreach ($target in $targets) { Stop-DemoProcessTree $target }
if (!$targets.Count) { Write-Output 'No running demo processes found.' }
Write-Output 'Saved sessions and logs are retained.'
