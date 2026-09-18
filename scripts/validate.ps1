param([switch]$SkipFaults)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$reportDir = Join-Path $projectRoot 'backend\artifacts\stage6\checks'
New-Item -ItemType Directory -Force -Path $reportDir | Out-Null
$pythonExe = Join-Path $projectRoot 'backend\.venv\Scripts\python.exe'
$ruffExe = Join-Path $projectRoot 'backend\.venv\Scripts\ruff.exe'
$pnpmExe = (Get-Command pnpm -ErrorAction Stop).Source
$results = [System.Collections.Generic.List[object]]::new()
function Invoke-Check([string]$Name, [string]$Directory, [string]$Executable, [string[]]$Arguments) {
    Push-Location (Join-Path $projectRoot $Directory)
    try {
        $started = Get-Date
        & $Executable @Arguments 2>&1 | Tee-Object -FilePath (Join-Path $reportDir "$Name.log") | Write-Host
        $exitCode = $LASTEXITCODE
        $results.Add(@{ name = $Name; exit_code = $exitCode; seconds = [math]::Round(((Get-Date) - $started).TotalSeconds, 2) })
        @{ created_at = (Get-Date).ToString('o'); real_model_calls = $false; checks = @($results.ToArray()) } | ConvertTo-Json -Depth 6 | Set-Content -Encoding utf8 (Join-Path $reportDir 'summary.json')
        if ($exitCode -ne 0) { throw "Check failed: $Name (exit $exitCode). See $reportDir" }
    } finally { Pop-Location }
}
$originalProvider = $env:LLM_PROVIDER
$originalQaArtifacts = $env:SUPPLEMENT_QA_ARTIFACTS
try {
    $env:LLM_PROVIDER = 'mock'
    $env:SUPPLEMENT_QA_ARTIFACTS = Join-Path $projectRoot 'backend\artifacts\stage6'
    Invoke-Check 'contracts' 'backend' $pythonExe @('-m', 'app.validate')
    Invoke-Check 'backend-tests' 'backend' $pythonExe @('-m', 'pytest', '--basetemp=artifacts/stage6/pytest-tmp')
    Invoke-Check 'lint' 'backend' $ruffExe @('check', 'app', 'tests', 'qa')
    Invoke-Check 'replay' 'backend' $pythonExe @('-m', 'app.replay', '--db', 'artifacts/stage6/replay.sqlite', '--report', 'artifacts/stage6/replay-report.json')
    Invoke-Check 'mock-language' 'backend' $pythonExe @('-m', 'app.language_demo', '--provider', 'mock', '--report', 'artifacts/stage6/mock-language-report.json')
    Invoke-Check 'http-structured' 'backend' $pythonExe @('-m', 'app.http_demo', '--db', 'artifacts/stage6/http.sqlite', '--report', 'artifacts/stage6/http-report.json')
    Invoke-Check 'http-language' 'backend' $pythonExe @('-m', 'app.http_demo', '--language', '--db', 'artifacts/stage6/http-language.sqlite', '--report', 'artifacts/stage6/http-language-report.json')
    if (!$SkipFaults) { Invoke-Check 'faults' 'backend' $pythonExe @('-m', 'qa.verify_faults') }
    Invoke-Check 'frontend-tests' 'frontend' $pnpmExe @('test')
    Invoke-Check 'frontend-contracts' 'frontend' $pnpmExe @('check:contracts')
    Invoke-Check 'frontend-build' 'frontend' $pnpmExe @('build')
    Invoke-Check 'frontend-types' 'frontend' $pnpmExe @('typecheck')
    Write-Output "All offline checks passed. Reports: $reportDir"
} finally {
    $env:LLM_PROVIDER = $originalProvider
    $env:SUPPLEMENT_QA_ARTIFACTS = $originalQaArtifacts
}
