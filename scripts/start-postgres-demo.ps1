param([ValidateSet('mock', 'openai')][string]$Provider = 'mock', [switch]$Dev)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$originalDatabaseUrl = $env:SUPPLEMENT_DATABASE_URL
try {
    & (Join-Path $PSScriptRoot 'start-postgres.ps1')
    . (Join-Path $PSScriptRoot 'use-postgres.ps1')
    Push-Location (Join-Path $projectRoot 'backend')
    try {
        & '.\.venv\Scripts\python.exe' -m app.dbtool upgrade
        if ($LASTEXITCODE -ne 0) { throw 'Schema upgrade failed; demo was not started.' }
    } finally { Pop-Location }
    & (Join-Path $PSScriptRoot 'start-demo.ps1') -Provider $Provider -Dev:$Dev
    Write-Output 'Storage: project-local PostgreSQL. Original SQLite demo records were not moved.'
} finally { $env:SUPPLEMENT_DATABASE_URL = $originalDatabaseUrl }
