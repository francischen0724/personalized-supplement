param(
    [ValidateSet('mock', 'openai')][string]$Provider = 'mock',
    [switch]$Dev
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $projectRoot 'backend'
$frontendDir = Join-Path $projectRoot 'frontend'
$pythonExe = Join-Path $backendDir '.venv\Scripts\python.exe'
$nodeExe = (Get-Command node -ErrorAction Stop).Source
$nextScript = Join-Path $frontendDir 'node_modules\next\dist\bin\next'
$logDir = Join-Path $frontendDir 'artifacts'
if (!(Test-Path -LiteralPath $pythonExe) -or !(Test-Path -LiteralPath $nextScript)) { throw 'Install backend and frontend dependencies first; see README.md.' }
if (!$Dev -and !(Test-Path -LiteralPath (Join-Path $frontendDir '.next\BUILD_ID'))) { throw 'Run pnpm build in frontend first, or pass -Dev.' }
foreach ($port in @(8000, 3000)) {
    if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) { throw "Port $port is already in use. Close that service or use the running demo." }
}
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$originalProvider = $env:LLM_PROVIDER
$originalTelemetry = $env:NEXT_TELEMETRY_DISABLED
try {
    $env:LLM_PROVIDER = $Provider
    $env:NEXT_TELEMETRY_DISABLED = '1'
    $backendProcess = Start-Process -FilePath $pythonExe -ArgumentList @('-m', 'uvicorn', 'app.main:create_app', '--factory', '--host', '127.0.0.1', '--port', '8000') -WorkingDirectory $backendDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'backend.log') -RedirectStandardError (Join-Path $logDir 'backend-error.log') -PassThru
    $nextMode = if ($Dev) { 'dev' } else { 'start' }
    $frontendProcess = Start-Process -FilePath $nodeExe -ArgumentList @("`"$nextScript`"", $nextMode, '--hostname', '127.0.0.1', '--port', '3000') -WorkingDirectory $frontendDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'frontend.log') -RedirectStandardError (Join-Path $logDir 'frontend-error.log') -PassThru
    @{ backend_pid = $backendProcess.Id; frontend_pid = $frontendProcess.Id; provider = $Provider; url = 'http://127.0.0.1:3000'; started_at = (Get-Date).ToString('o') } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $logDir 'processes.json')
    Write-Output "Demo: http://127.0.0.1:3000 (provider: $Provider)"
    Write-Output "Backend PID: $($backendProcess.Id); frontend PID: $($frontendProcess.Id). Logs: $logDir"
} finally {
    $env:LLM_PROVIDER = $originalProvider
    $env:NEXT_TELEMETRY_DISABLED = $originalTelemetry
}
