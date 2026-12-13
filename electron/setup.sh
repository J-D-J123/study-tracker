#!/usr/bin/env bash
# Usage: bash setup.sh           keeps an existing database
#        bash setup.sh --reset   DELETES the database and rebuilds it
set -e
cd "$(dirname "$0")"

npm install
[ -d .venv ] || python3 -m venv .venv
.venv/bin/pip install mysql-connector-python

read -rsp "Password for the app's database user: " PW; echo
if [[ -z "$PW" || "$PW" == *"'"* || "$PW" == *'\'* ]]; then
  echo "Password can't be empty or contain ' or \\"; exit 1
fi

if [ "$1" = "--reset" ]; then
  read -rp "This deletes ALL study_tracker data. Type yes to continue: " OK
  [ "$OK" = "yes" ] || exit 1
  sudo mysql -e "DROP DATABASE IF EXISTS study_tracker;"
fi

EXISTS=$(sudo mysql -N -e "SHOW DATABASES LIKE 'study_tracker';")
if [ -z "$EXISTS" ]; then
  sudo mysql < phase3.sql || {
    echo "phase3.sql failed. Fix it, then run: bash setup.sh --reset"; exit 1; }
else
  echo "Database already exists, keeping it."
fi

sudo mysql <<SQL
CREATE USER IF NOT EXISTS 'hourglass'@'localhost' IDENTIFIED BY '$PW';
ALTER USER 'hourglass'@'localhost' IDENTIFIED BY '$PW';
GRANT SELECT, INSERT, UPDATE, DELETE ON study_tracker.* TO 'hourglass'@'localhost';
SQL

source .venv/bin/activate
export HOURGLASS_DB_PASSWORD="$PW"
npm start