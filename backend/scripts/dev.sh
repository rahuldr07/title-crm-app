#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

ENV_FILE=.env.dev
OWNER_URL=postgresql://titlecrm_owner:titlecrm_owner@localhost:5433/titlecrm
APP_PASSWORD=titlecrm_app_dev

docker compose up -d --wait

if [ ! -f "$ENV_FILE" ]; then
  keyset=$(uv run python -c 'import tink; from tink import aead, secret_key_access; from titlecrm.core.crypto import keysets; aead.register(); print(keysets.serialize(tink.new_keyset_handle(aead.aead_key_templates.AES256_GCM), secret_key_access.TOKEN))')
  cat > "$ENV_FILE" <<EOF
TITLECRM_ENVIRONMENT=development
TITLECRM_OWNER_DATABASE_URL=$OWNER_URL
TITLECRM_DATABASE_URL=postgresql://titlecrm_app:$APP_PASSWORD@localhost:5433/titlecrm
TITLECRM_SESSION_SECRET=$(openssl rand -hex 32)
TITLECRM_PASSWORD_PEPPER=$(openssl rand -hex 32)
TITLECRM_MASTER_KEYSET='$keyset'
TITLECRM_ALLOWED_ORIGINS='["http://localhost:5173"]'
TITLECRM_PASSKEY_RP_ID=localhost
TITLECRM_APP_BASE_URL=http://localhost:5173
TITLECRM_SMTP_URL=smtp://localhost:1025
FORWARDED_ALLOW_IPS=127.0.0.1
EOF
  echo "wrote $ENV_FILE"
fi

set -a
. ./"$ENV_FILE"
set +a

uv run alembic upgrade head
psql "$OWNER_URL" -q -c "ALTER ROLE titlecrm_app LOGIN PASSWORD '$APP_PASSWORD'"

if [ "${1:-}" = "company" ]; then
  uv run python -m titlecrm.provision \
    --slug "${2:-keystone}" --name "${3:-Keystone Abstract}" \
    --admin-email "${4:-admin@keystone.localhost}" --admin-name "${5:-Kim Admin}"
  echo "invite sent: open http://localhost:8025"
fi
