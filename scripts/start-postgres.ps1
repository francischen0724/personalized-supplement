param([int]$Port = 55432)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $projectRoot '.env.postgres'
if (!(Test-Path -LiteralPath $envFile)) {
    $password = [Guid]::NewGuid().ToString('N') + [Guid]::NewGuid().ToString('N')
    [IO.File]::WriteAllText($envFile, "POSTGRES_PASSWORD=$password`nPOSTGRES_PORT=$Port`n")
}
Push-Location $projectRoot
try {
    & docker compose --env-file $envFile up -d --wait --wait-timeout 120 postgres
    if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL did not start; inspect Docker Desktop and compose logs.' }
    Write-Output 'Local PostgreSQL is ready. Credentials are in ignored .env.postgres; existing data is preserved.'
} finally { Pop-Location }
