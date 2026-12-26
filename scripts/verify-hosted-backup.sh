#!/usr/bin/env bash
set -euo pipefail

: "${BACKUP_FILE:?Set BACKUP_FILE to a hosted backup dump.}"
: "${DATABASE_URL:?Set DATABASE_URL to the live database whose backup is being tested.}"
: "${RESTORE_DATABASE_URL:?Set RESTORE_DATABASE_URL to a disposable restore database.}"

command -v pg_restore >/dev/null 2>&1 || { echo "pg_restore not found. Install PostgreSQL client tools." >&2; exit 1; }
command -v createdb >/dev/null 2>&1 || { echo "createdb not found. Install PostgreSQL client tools." >&2; exit 1; }

if [[ ! -f "$BACKUP_FILE" ]]; then
  echo "Backup file not found: $BACKUP_FILE" >&2
  exit 1
fi

database_name="$(node -e "const u=new URL(process.argv[1]); process.stdout.write(u.pathname.replace(/^\\//,''))" "$RESTORE_DATABASE_URL")"
if [[ "$database_name" != *test* && "$database_name" != *restore* ]]; then
  echo "Refusing to restore: database name must contain 'test' or 'restore'."
  exit 1
fi

pg_restore --dbname="$RESTORE_DATABASE_URL" --clean --if-exists --no-owner --no-privileges "$BACKUP_FILE"
node scripts/verify-restore.js
