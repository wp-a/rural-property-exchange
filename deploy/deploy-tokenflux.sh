#!/usr/bin/env bash
set -euo pipefail

# One-command production deployment to https://tokenflux.vip/
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REMOTE_HOST="${REMOTE_HOST:-ubuntu@40.160.138.108}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/id_ed25519}"

cd "$ROOT_DIR"
echo "[1/3] Building frontend & backend and running E2E test suite..."
pnpm build
pnpm test

echo "[2/3] Syncing artifacts to ${REMOTE_HOST}:/opt/rural-property-exchange/app/..."
rsync -az --delete \
  --exclude 'node_modules' \
  --exclude '.git' \
  --exclude 'server/data' \
  --exclude 'web/node_modules' \
  --exclude 'server/node_modules' \
  -e "ssh -i ${SSH_KEY}" \
  "$ROOT_DIR/" \
  "${REMOTE_HOST}:/opt/rural-property-exchange/app/"

echo "[3/3] Updating production dependencies and restarting systemd service..."
ssh -i "$SSH_KEY" "$REMOTE_HOST" 'set -euo pipefail
export PATH="/opt/rural-property-exchange/runtime/node/bin:$PATH"
cd /opt/rural-property-exchange/app
CI=true pnpm install --prod --frozen-lockfile --filter @rpe/server
sudo systemctl restart rural-property-exchange.service
sleep 1
curl -fsS http://127.0.0.1:18680/api/health && echo ""
'

echo "Deployed successfully to https://tokenflux.vip/"
