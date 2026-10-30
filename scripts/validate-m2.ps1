param([string]$ArtifactDirectory = '')
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$originalDatabaseUrl = $env:SUPPLEMENT_DATABASE_URL
$originalTestUrl = $env:SUPPLEMENT_TEST_DATABASE_URL
try {
    & (Join-Path $PSScriptRoot 'start-postgres.ps1')
    Push-Location $projectRoot
    try {
        $exists = & docker compose --env-file .env.postgres exec -T postgres psql -U supplement -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='supplement_test'"
        if ($LASTEXITCODE -ne 0) { throw 'Unable to inspect the local test database.' }
        if (($exists -join '').Trim() -ne '1') {
            & docker compose --env-file .env.postgres exec -T postgres createdb -U supplement supplement_test
            if ($LASTEXITCODE -ne 0) { throw 'Unable to create the local test database.' }
        }
    } finally { Pop-Location }
    . (Join-Path $PSScriptRoot 'use-postgres.ps1') -Database supplement_test
    $env:SUPPLEMENT_TEST_DATABASE_URL = $env:SUPPLEMENT_DATABASE_URL
    & (Join-Path $PSScriptRoot 'validate.ps1') -Postgres -RestartPostgresContainer -ArtifactDirectory $ArtifactDirectory
} finally {
    $env:SUPPLEMENT_DATABASE_URL = $originalDatabaseUrl
    $env:SUPPLEMENT_TEST_DATABASE_URL = $originalTestUrl
}
