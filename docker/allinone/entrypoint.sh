#!/bin/sh
# Prepares /data on first start, then hands over to supervisord.
set -eu

DATA=/data
PGDATA="$DATA/postgres"
mkdir -p "$DATA/pdfs" "$DATA/paddlex" "$DATA/hf-cache"

# One signing key per volume, unless the caller gives one.
if [ -z "${SECRET_KEY:-}" ]; then
    [ -s "$DATA/secret_key" ] || head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$DATA/secret_key"
    SECRET_KEY="$(cat "$DATA/secret_key")"
fi
export SECRET_KEY

# PaddleOCR keeps its models here; keep them on the volume.
[ -e /root/.paddlex ] || ln -s "$DATA/paddlex" /root/.paddlex

if [ ! -s "$PGDATA/PG_VERSION" ]; then
    mkdir -p "$PGDATA"
    chown -R postgres:postgres "$PGDATA"
    chmod 700 "$PGDATA"
    su postgres -c "initdb -D '$PGDATA' --auth-local=trust --auth-host=scram-sha-256 -E UTF8"
    su postgres -c "pg_ctl -D '$PGDATA' -o '-c listen_addresses=127.0.0.1' -w start"
    psql -U postgres -h 127.0.0.1 -v ON_ERROR_STOP=1 <<SQL
CREATE ROLE "$DB_USER" LOGIN PASSWORD '$DB_PASSWORD';
CREATE DATABASE "$DB_NAME" OWNER "$DB_USER";
SQL
    psql -U postgres -h 127.0.0.1 -d "$DB_NAME" -v ON_ERROR_STOP=1 -c "CREATE EXTENSION IF NOT EXISTS vector"
    su postgres -c "pg_ctl -D '$PGDATA' -m fast -w stop"
fi
chown -R postgres:postgres "$PGDATA"

if [ ! -e "$LLAMA_MODEL_PATH_IN_CONTAINER" ]; then
    echo "warning: no model at $LLAMA_MODEL_PATH_IN_CONTAINER; mount one at /models" >&2
fi

exec /usr/bin/supervisord -n -c /etc/supervisor/supervisord.conf
