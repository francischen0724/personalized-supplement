param([string]$Database = 'supplement')
# Dot-source this script to select the local DB for commands in the current PowerShell process.
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $projectRoot '.env.postgres'
if (!(Test-Path -LiteralPath $envFile)) { throw 'Run scripts/start-postgres.ps1 first.' }
if ($Database -notmatch '^[a-z][a-z0-9_]*$') { throw 'Invalid local database name.' }
$localSettings = ConvertFrom-StringData (Get-Content -LiteralPath $envFile -Raw)
$databasePassword = [Uri]::EscapeDataString($localSettings.POSTGRES_PASSWORD)
$databasePort = [int]$localSettings.POSTGRES_PORT
$env:SUPPLEMENT_DATABASE_URL = "postgresql+psycopg://supplement:${databasePassword}@127.0.0.1:${databasePort}/$Database"
Write-Output "Selected local PostgreSQL: 127.0.0.1:$databasePort/$Database"
