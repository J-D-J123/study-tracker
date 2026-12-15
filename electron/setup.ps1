# Usage: .\setup.ps1          keeps an existing database
#        .\setup.ps1 -Reset   DELETES the database and rebuilds it
param([switch]$Reset, [switch]$Sample)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$dbName = if ($Sample) { 'study_tracker_sample' } else { 'study_tracker' }
$dbUser = if ($Sample) { 'hourglass_sample' } else { 'hourglass' }

function Check($step) { if ($LASTEXITCODE -ne 0) { throw "$step failed" } }

npm install; Check 'npm install'
if (-not (Test-Path .venv)) { python -m venv .venv; Check 'Creating .venv' }
.venv\Scripts\pip install mysql-connector-python; Check 'pip install'

$secure = Read-Host "Password for the app's database user" -AsSecureString
$pw = [System.Net.NetworkCredential]::new('', $secure).Password
if (-not $pw -or $pw -match "['\\]") { throw "Password can't be empty or contain ' or \" }

Write-Host "MySQL will ask for your ROOT password a few times."

if ($Reset) {
    if ((Read-Host "This deletes ALL $dbName data. Type yes to continue") -ne 'yes') { exit 1 }
    "DROP DATABASE IF EXISTS $dbName;" | mysql -u root -p; Check 'Dropping database'
}

$exists = "SHOW DATABASES LIKE '$dbName';" | mysql -u root -p -N; Check 'MySQL login'
if (-not $exists) {
    (Get-Content -Raw phase3.sql).Replace('study_tracker', $dbName) | mysql -u root -p
    Check 'phase3.sql (fix it, then run with -Reset)'
} else {
    Write-Host "Database already exists, keeping it."
}

@"
CREATE USER IF NOT EXISTS '$dbUser'@'localhost' IDENTIFIED BY '$pw';
ALTER USER '$dbUser'@'localhost' IDENTIFIED BY '$pw';
GRANT SELECT, INSERT, UPDATE, DELETE ON $dbName.* TO '$dbUser'@'localhost';
"@ | mysql -u root -p; Check 'Creating database user'

if ($Sample) {
    Get-Content -Raw sample-data.sql | mysql -u root -p $dbName
    Check 'Loading sample data'
    Write-Host 'Sample database ready. Log in as alex@example.com.'
}
$env:HOURGLASS_DB_NAME = $dbName
$env:HOURGLASS_DB_USER = $dbUser
$env:PATH = "$PSScriptRoot\.venv\Scripts;$env:PATH"
$env:HOURGLASS_DB_PASSWORD = $pw
npm start