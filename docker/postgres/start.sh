#!/bin/bash
set -euo pipefail

if [[ -z ${POSTGRES_PASSWORD:-} ]]; then
  key=/run/deskflow-db/password
  if [[ ! -e $key ]]; then
    if [[ -s $PGDATA/PG_VERSION ]]; then
      echo "Existing database requires its original POSTGRES_PASSWORD or postgres_key volume." >&2
      exit 1
    fi
    # Create a complete key before making it visible to clients.
    (umask 027; head -c 32 /dev/urandom | sha256sum | cut -d ' ' -f 1 > "$key.tmp")
    mv "$key.tmp" "$key"
  fi
  if ! grep -Eq '^[0-9a-f]{64}$' "$key"; then
    echo "Invalid PostgreSQL key. Restore the original postgres_key volume." >&2
    exit 1
  fi
  export POSTGRES_PASSWORD_FILE="$key"
fi
exec docker-entrypoint.sh "$@"
