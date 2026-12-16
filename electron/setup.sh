#!/usr/bin/env bash
# Usage: bash setup.sh           keeps an existing database
#        bash setup.sh --reset   DELETES the database and rebuilds it
set -eo pipefail
cd "$(dirname "$0")"

DB_NAME=study_tracker
DB_USER=hourglass
RESET=false
for arg in "$@"; do
  case "$arg" in
    --sample) DB_NAME=study_tracker_sample; DB_USER=hourglass_sample ;;
    --reset) RESET=true ;;
    *) echo "Usage: bash setup.sh [--sample] [--reset]"; exit 1 ;;
  esac
done

npm install
[ -d .venv ] || python3 -m venv .venv
.venv/bin/pip install mysql-connector-python

read -rsp "Password for the app's database user: " PW; echo
if [[ -z "$PW" || "$PW" == *"'"* || "$PW" == *'\'* ]]; then
  echo "Password can't be empty or contain ' or \\"; exit 1
fi

if [ "$RESET" = true ]; then
  read -rp "This deletes ALL $DB_NAME data. Type yes to continue: " OK
  [ "$OK" = "yes" ] || exit 1
  sudo mysql -e "DROP DATABASE IF EXISTS $DB_NAME;"
fi

EXISTS=$(sudo mysql -N -e "SHOW DATABASES LIKE '$DB_NAME';")
if [ -z "$EXISTS" ]; then
  sed "s/study_tracker/$DB_NAME/g" phase3.sql | sudo mysql || {
    echo "phase3.sql failed. Fix it, then run: bash setup.sh --reset"; exit 1; }
else
  echo "Database already exists, keeping it."
fi

sudo mysql <<SQL
CREATE USER IF NOT EXISTS '$DB_USER'@'localhost' IDENTIFIED BY '$PW';
ALTER USER '$DB_USER'@'localhost' IDENTIFIED BY '$PW';
GRANT SELECT, INSERT, UPDATE, DELETE ON $DB_NAME.* TO '$DB_USER'@'localhost';
SQL

if [ "$DB_NAME" = study_tracker_sample ]; then
  sudo mysql "$DB_NAME" < sample-data.sql
  echo "Sample database ready. Log in as alex@example.com."
fi
export HOURGLASS_DB_NAME="$DB_NAME"
export HOURGLASS_DB_USER="$DB_USER"
source .venv/bin/activate
export HOURGLASS_DB_PASSWORD="$PW"
npm start