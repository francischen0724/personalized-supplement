param(
    [switch]$SkipFaults,
    [switch]$Postgres,
    [switch]$RestartPostgresContainer,
    [string]$ArtifactDirectory = ''
)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
if ($Postgres -and !$env:SUPPLEMENT_TEST_DATABASE_URL) { throw 'Set SUPPLEMENT_TEST_DATABASE_URL or use scripts/validate-m2.ps1.' }
if ($RestartPostgresContainer -and !$Postgres) { throw '-RestartPostgresContainer requires -Postgres.' }
if (!$ArtifactDirectory) {
    $runName = (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [Guid]::NewGuid().ToString('N').Substring(0,8)
    $ArtifactDirectory = Join-Path $projectRoot "backend\artifacts\checks\$runName"
}
$ArtifactDirectory = [IO.Path]::GetFullPath($ArtifactDirectory)
if (Test-Path -LiteralPath $ArtifactDirectory) { throw 'Use a new artifact directory; previous reports are preserved.' }
$reportDir = Join-Path $ArtifactDirectory 'checks'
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
$originalDatabaseUrl = $env:SUPPLEMENT_DATABASE_URL
try {
    $env:LLM_PROVIDER = 'mock'
    $env:SUPPLEMENT_QA_ARTIFACTS = $ArtifactDirectory
    $env:SUPPLEMENT_DATABASE_URL = ''
    Invoke-Check 'contracts' 'backend' $pythonExe @('-m', 'app.validate')
    Invoke-Check 'backend-tests' 'backend' $pythonExe @('-m', 'pytest', '--tb=short', "--basetemp=$ArtifactDirectory/pytest-tmp", "--junitxml=$reportDir/backend-tests.xml")
    Invoke-Check 'lint' 'backend' $ruffExe @('check', 'app', 'tests', 'qa', 'migrations')
    if ($Postgres) {
        Invoke-Check 'backend-tests-postgres' 'backend' $pythonExe @('-m', 'pytest', '--postgres', '--tb=short', "--basetemp=$ArtifactDirectory/pytest-postgres-tmp", "--junitxml=$reportDir/backend-tests-postgres.xml")
        $postgresArguments = @('-m', 'qa.verify_postgres', '--report-dir', "$ArtifactDirectory/postgres")
        if ($RestartPostgresContainer) { $postgresArguments += '--restart-container' }
        Invoke-Check 'postgres-e2e' 'backend' $pythonExe $postgresArguments
    }
    Invoke-Check 'replay' 'backend' $pythonExe @('-m', 'app.replay', '--db', "$ArtifactDirectory/replay.sqlite", '--report', "$ArtifactDirectory/replay-report.json")
    Invoke-Check 'mock-language' 'backend' $pythonExe @('-m', 'app.language_demo', '--provider', 'mock', '--report', "$ArtifactDirectory/mock-language-report.json")
    Invoke-Check 'm3-plan-smoke' 'backend' $pythonExe @('-m', 'qa.verify_m3', '--provider', 'mock', '--report-dir', "$ArtifactDirectory/m3-plans")
    Invoke-Check 'm3-plan-replay' 'backend' $pythonExe @('-m', 'app.plan_replay', "$ArtifactDirectory/m3-plans/current.json")
    Invoke-Check 'http-structured' 'backend' $pythonExe @('-m', 'app.http_demo', '--db', "$ArtifactDirectory/http.sqlite", '--report', "$ArtifactDirectory/http-report.json")
    Invoke-Check 'http-language' 'backend' $pythonExe @('-m', 'app.http_demo', '--language', '--db', "$ArtifactDirectory/http-language.sqlite", '--report', "$ArtifactDirectory/http-language-report.json")
    if (!$SkipFaults) { Invoke-Check 'faults' 'backend' $pythonExe @('-m', 'qa.verify_faults') }
    Invoke-Check 'frontend-tests' 'frontend' $pnpmExe @('test')
    Invoke-Check 'frontend-contracts' 'frontend' $pnpmExe @('check:contracts')
    Invoke-Check 'frontend-build' 'frontend' $pnpmExe @('build')
    Invoke-Check 'frontend-types' 'frontend' $pnpmExe @('typecheck')
    Write-Output "All offline checks passed. Reports: $reportDir"
} finally {
    $env:LLM_PROVIDER = $originalProvider
    $env:SUPPLEMENT_QA_ARTIFACTS = $originalQaArtifacts
    $env:SUPPLEMENT_DATABASE_URL = $originalDatabaseUrl
}
