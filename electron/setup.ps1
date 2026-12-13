# Usage: .\setup.ps1          keeps an existing database
#        .\setup.ps1 -Reset   DELETES the database and rebuilds it
param([switch]$Reset)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

function Check($step) { if ($LASTEXITCODE -ne 0) { throw "$step failed" } }

npm install; Check 'npm install'
if (-not (Test-Path .venv)) { python -m venv .venv; Check 'Creating .venv' }
.venv\Scripts\pip install mysql-connector-python; Check 'pip install'

$secure = Read-Host "Password for the app's database user" -AsSecureString
$pw = [System.Net.NetworkCredential]::new('', $secure).Password
if (-not $pw -or $pw -match "['\\]") { throw "Password can't be empty or contain ' or \" }

Write-Host "MySQL will ask for your ROOT password a few times."

if ($Reset) {
    if ((Read-Host "This deletes ALL study_tracker data. Type yes to continue") -ne 'yes') { exit 1 }
    "DROP DATABASE IF EXISTS study_tracker;" | mysql -u root -p; Check 'Dropping database'
}

$exists = "SHOW DATABASES LIKE 'study_tracker';" | mysql -u root -p -N; Check 'MySQL login'
if (-not $exists) {
    cmd /c "mysql -u root -p < phase3.sql"
    Check 'phase3.sql (fix it, then run with -Reset)'
} else {
    Write-Host "Database already exists, keeping it."
}

@"
CREATE USER IF NOT EXISTS 'hourglass'@'localhost' IDENTIFIED BY '$pw';
ALTER USER 'hourglass'@'localhost' IDENTIFIED BY '$pw';
GRANT SELECT, INSERT, UPDATE, DELETE ON study_tracker.* TO 'hourglass'@'localhost';
"@ | mysql -u root -p; Check 'Creating database user'

$env:PATH = "$PSScriptRoot\.venv\Scripts;$env:PATH"
$env:HOURGLASS_DB_PASSWORD = $pw
npm start