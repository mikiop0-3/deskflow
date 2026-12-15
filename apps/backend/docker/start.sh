#!/bin/sh
set -eu
target=$1
shift

# The worker shares this image but has no database or credential mounts.
if [ -n "${POSTGRES_DB:-}" ]; then
  password=${POSTGRES_PASSWORD:-}
  if [ -z "$password" ]; then
    password=$(cat /run/deskflow-db/password)
  fi
  export DATABASE_URL="postgresql://$POSTGRES_USER:$password@postgres:5432/$POSTGRES_DB?schema=public"
  unset password POSTGRES_PASSWORD

  # Only fill blanks. Explicit values still go through the normal validators.
  if [ "$target" = migrate ]; then
    SEED_ADMIN_PASSWORD=${SEED_ADMIN_PASSWORD:-$(node /opt/deskflow/key.cjs ADMIN)}
    SEED_AGENT_PASSWORD=${SEED_AGENT_PASSWORD:-$(node /opt/deskflow/key.cjs AGENT)}
    SEED_EMPLOYEE_PASSWORD=${SEED_EMPLOYEE_PASSWORD:-$(node /opt/deskflow/key.cjs EMPLOYEE)}
    export SEED_ADMIN_PASSWORD SEED_AGENT_PASSWORD SEED_EMPLOYEE_PASSWORD
  else
    JWT_SECRET=${JWT_SECRET:-$(node /opt/deskflow/key.cjs JWT)}
    export JWT_SECRET
  fi
fi

exec /usr/local/bin/docker-entrypoint.sh "$@"
