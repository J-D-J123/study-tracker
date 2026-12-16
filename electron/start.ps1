# Launch an existing installation without running setup.
param([switch]$Sample)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$env:HOURGLASS_DB_NAME = if ($Sample) { 'study_tracker_sample' } else { 'study_tracker' }
$env:HOURGLASS_DB_USER = if ($Sample) { 'hourglass_sample' } else { 'hourglass' }

if (-not (Test-Path .venv\Scripts\python.exe) -or -not (Test-Path node_modules)) {
    throw 'Dependencies are missing. Run .\setup.ps1 once first.'
}

$env:PATH = "$PSScriptRoot\.venv\Scripts;$env:PATH"
if (-not $env:HOURGLASS_DB_PASSWORD) {
    $secure = Read-Host "Password for the app's database user" -AsSecureString
    $env:HOURGLASS_DB_PASSWORD = [System.Net.NetworkCredential]::new('', $secure).Password
}
npm start
exit $LASTEXITCODE
