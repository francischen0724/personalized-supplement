param(
    [ValidateSet('mock', 'openai')][string]$Provider = 'mock',
    [int]$FrontendPort = 3010,
    [int]$BackendPort = 8010
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $projectRoot 'backend'
$frontendDir = Join-Path $projectRoot 'frontend'
$pythonExe = Join-Path $backendDir '.venv\Scripts\python.exe'
$nodeExe = (Get-Command node -ErrorAction Stop).Source
$nextScript = Join-Path $frontendDir 'node_modules\next\dist\bin\next'
$logDir = Join-Path $frontendDir 'artifacts\demo2'
if ($Provider -eq 'openai' -and !$env:OPENAI_API_KEY -and !$env:LLM_API_KEY) {
    throw 'Set OPENAI_API_KEY or LLM_API_KEY before using openai. Use -Provider mock for offline examples.'
}
foreach ($port in @($FrontendPort, $BackendPort)) {
    if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) {
        throw "Port $port is in use. Choose another pair of ports or use the running demo."
    }
}
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$previous = @{}
foreach ($name in @('LLM_PROVIDER', 'SUPPLEMENT_DB_PATH', 'SUPPLEMENT_DATABASE_URL', 'SUPPLEMENT_BACKEND_URL', 'NEXT_TELEMETRY_DISABLED')) {
    $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
}
try {
    $env:LLM_PROVIDER = $Provider
    $env:SUPPLEMENT_DATABASE_URL = ''
    $env:SUPPLEMENT_DB_PATH = Join-Path $backendDir 'artifacts\demo2-local.sqlite'
    $env:SUPPLEMENT_BACKEND_URL = "http://127.0.0.1:$BackendPort"
    $env:NEXT_TELEMETRY_DISABLED = '1'
    $backendProcess = Start-Process -FilePath $pythonExe -ArgumentList @('-m', 'uvicorn', 'app.main:create_app', '--factory', '--host', '127.0.0.1', '--port', $BackendPort) -WorkingDirectory $backendDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'backend.log') -RedirectStandardError (Join-Path $logDir 'backend-error.log') -PassThru
    $frontendProcess = Start-Process -FilePath $nodeExe -ArgumentList @("`"$nextScript`"", 'dev', '--hostname', '127.0.0.1', '--port', $FrontendPort) -WorkingDirectory $frontendDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir 'frontend.log') -RedirectStandardError (Join-Path $logDir 'frontend-error.log') -PassThru
    @{ backend_pid = $backendProcess.Id; frontend_pid = $frontendProcess.Id; provider = $Provider; url = "http://127.0.0.1:$FrontendPort/demo2"; backend_port = $BackendPort; frontend_port = $FrontendPort; started_at = (Get-Date).ToString('o') } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $logDir 'processes.json')
    Write-Output "Demo 2.0: http://127.0.0.1:$FrontendPort/demo2 (provider: $Provider)"
} finally {
    foreach ($name in $previous.Keys) { [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process') }
}
