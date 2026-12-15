#!/bin/bash
set -euo pipefail
if [[ ${1:-} == health ]]; then
  exec 3<>/dev/tcp/127.0.0.1/9000
  printf 'GET /minio/health/ready HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n' >&3
  read -r protocol status rest <&3
  [[ $status == 200 ]]
  exit
fi

# Keep the local credential outside the image, Compose environment and object data.
umask 077
key=/run/deskflow-storage/key
if [[ ! -s $key ]]; then
  head -c 32 /dev/urandom | sha256sum | cut -d ' ' -f 1 > "$key.tmp"
  mv "$key.tmp" "$key"
fi
MINIO_ROOT_PASSWORD=$(cat "$key")
export MINIO_ROOT_PASSWORD
exec /usr/bin/minio server /data --address :9000
