param(
    [ValidateSet('Start', 'Stop')][string]$Action = 'Start',
    [switch]$NoBrowser
)
$ErrorActionPreference = 'Stop'
try {
    if ($Action -eq 'Stop') {
        & (Join-Path $PSScriptRoot 'stop-demo.ps1')
        exit 0
    }

    # Explorer does not inherit the Node directory added by Codex.
    if (!(Get-Command node -ErrorAction SilentlyContinue)) {
        $runtimeDirectory = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin'
        if (!(Test-Path -LiteralPath (Join-Path $runtimeDirectory 'node.exe'))) {
            throw 'Node.js was not found. Install Node.js or restore the local Codex runtime.'
        }
        $env:Path = "$runtimeDirectory;$env:Path"
    }
    if (!$env:OPENAI_API_KEY -and !$env:LLM_API_KEY) {
        throw 'No API key is configured. Set OPENAI_API_KEY in your Windows user environment, then launch again.'
    }
    $env:LLM_MODEL = 'gpt-6-luna'
    $alreadyReady = $false
    try {
        $health = Invoke-RestMethod 'http://127.0.0.1:3000/backend/health' -TimeoutSec 2
        $alreadyReady = $health.status -eq 'ok' -and $health.language_provider -eq 'openai'
    } catch { }
    if ($alreadyReady) {
        Write-Host 'ABL is already running: http://127.0.0.1:3000'
        if (!$NoBrowser) { Start-Process 'http://127.0.0.1:3000' }
        exit 0
    }
    # Recover a partial launch; unrelated processes are left alone.
    & (Join-Path $PSScriptRoot 'stop-demo.ps1')
    & (Join-Path $PSScriptRoot 'start-demo.ps1') -Provider openai

    Write-Host 'Waiting for ABL to become ready...'
    $ready = $false
    $deadline = (Get-Date).AddSeconds(30)
    do {
        try {
            $health = Invoke-RestMethod 'http://127.0.0.1:3000/backend/health' -TimeoutSec 2
            $page = Invoke-WebRequest 'http://127.0.0.1:3000' -UseBasicParsing -TimeoutSec 2
            $ready = $health.status -eq 'ok' -and $health.language_provider -eq 'openai' -and $page.StatusCode -eq 200
        } catch { $ready = $false }
        if (!$ready) { Start-Sleep -Milliseconds 500 }
    } while (!$ready -and (Get-Date) -lt $deadline)
    if (!$ready) {
        throw 'ABL did not become ready. Check frontend\artifacts\backend-error.log and frontend-error.log. Stop ABL before retrying.'
    }
    Write-Host 'ABL is ready: http://127.0.0.1:3000'
    if (!$NoBrowser) { Start-Process 'http://127.0.0.1:3000' }
} catch {
    Write-Host ("ABL: " + $_.Exception.Message) -ForegroundColor Red
    exit 1
}
