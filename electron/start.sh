#!/usr/bin/env bash
# Launch an existing installation without running setup.
set -e
cd "$(dirname "$0")"

case "${1:-}" in
  --sample) export HOURGLASS_DB_NAME=study_tracker_sample HOURGLASS_DB_USER=hourglass_sample ;;
  "") export HOURGLASS_DB_NAME=study_tracker HOURGLASS_DB_USER=hourglass ;;
  *) echo "Usage: bash start.sh [--sample]"; exit 1 ;;
esac

if [ ! -f .venv/bin/activate ] || [ ! -d node_modules ]; then
  echo "Dependencies are missing. Run bash setup.sh once first."
  exit 1
fi

source .venv/bin/activate
if [ -z "${HOURGLASS_DB_PASSWORD:-}" ]; then
  read -rsp "Password for the app's database user: " HOURGLASS_DB_PASSWORD
  echo
fi
export HOURGLASS_DB_PASSWORD
npm start
